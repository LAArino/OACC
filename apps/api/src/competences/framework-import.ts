// SPDX-License-Identifier: EUPL-1.2
/**
 * Planning of `import-competence-framework` and `import-esco` (ADR-0019): a pure function from the
 * parsed framework file and the state of the database to the refusals, or to the
 * operations to apply and the import report. No I/O, so every rule is unit-tested
 * without a database; the command applies the plan in one transaction.
 */
import type {
  CompetenceAltLabels,
  CompetenceFileTerm,
  CompetenceFrameworkFile,
  CompetenceFrameworkScope,
  CompetenceImportReport,
  CompetenceTermKind,
  CompetenceTermStatus,
  LocalizedLabel,
} from '@oecp/schemas';

/** A term as stored (broader terms as codes). */
export interface CurrentTerm {
  code: string;
  uri: string | null;
  kind: CompetenceTermKind;
  assignable: boolean;
  label: LocalizedLabel;
  description: LocalizedLabel | null;
  /** Absent means none. */
  alt_labels?: CompetenceAltLabels | null;
  status: CompetenceTermStatus;
  obsolete_since_version: string | null;
  replaced_by: string[];
  sort_order: number;
  /** Codes of the broader terms. */
  parents: string[];
}

export interface CurrentFrameworkState {
  /** Version loaded now; null when the framework is not in the database. */
  version: string | null;
  /** Part of a larger source that is loaded (ESCO); null or absent for a file. */
  scope?: CompetenceFrameworkScope | null;
  terms: readonly CurrentTerm[];
  /** URI → `<framework>:<code>` of the terms of OTHER frameworks that have one. */
  foreignUris: ReadonlyMap<string, string>;
}

export interface PlanOptions {
  confirmObsolete: boolean;
  /** A dry run reports the in-use-obsolete condition instead of refusing it. */
  dryRun?: boolean;
}

export type TermAction =
  | 'create'
  | 'update'
  | 'unchanged'
  | 'obsolete'
  | 'reactivate'
  /** Absent from the file and already obsolete: left as it is. */
  | 'keep';

export interface TermPlan {
  code: string;
  action: TermAction;
  /** The file's term; null for one absent from the file. */
  file: CompetenceFileTerm | null;
  status: CompetenceTermStatus;
  /** Value to store; null when active. */
  obsolete_since_version: string | null;
  replaced_by: string[];
  /** Existing term: some column differs from the file (for an `obsolete` or `reactivate` too). */
  fieldsChanged: boolean;
  /** The broader edges of the term must be replaced with `parents`. */
  edgesChanged: boolean;
  /** Broader terms after the import. */
  parents: string[];
}

export interface ObsoleteInUse {
  code: string;
  label: LocalizedLabel;
  replaced_by: string[];
  courses: number;
}

export interface FrameworkImportPlan {
  ok: true;
  /** First import: the framework row is created. */
  firstImport: boolean;
  terms: TermPlan[];
  /** Code → codes of all its transitive broader terms, for every term of the framework. */
  ancestors: Map<string, string[]>;
  report: CompetenceImportReport;
  /** Obsolete terms (after the import) that courses are tagged with. */
  obsoleteInUse: ObsoleteInUse[];
  /**
   * Terms that would become obsolete while courses are tagged with them, not
   * confirmed: only on a dry run (a real import is refused). Null otherwise.
   */
  unconfirmedObsolete: { terms: number; courseTags: number } | null;
}

export interface FrameworkImportRefusal {
  ok: false;
  reasons: string[];
}

export type FrameworkImportResult = FrameworkImportPlan | FrameworkImportRefusal;

/** Structural JSON equality, independent of key order. */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => sameJson(v, b[i]));
  }
  const ka = Object.keys(a as object).sort();
  const kb = Object.keys(b as object).sort();
  return (
    ka.length === kb.length &&
    ka.every(
      (k, i) =>
        k === kb[i] &&
        sameJson((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
    )
  );
}

const sameSet = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && [...a].sort().join('\0') === [...b].sort().join('\0');

const sameList = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((v, i) => v === b[i]);

/** Text of a label for messages and output: English, else the first language. */
export function labelText(label: Readonly<Record<string, string>>): string {
  return label['en'] ?? Object.values(label)[0] ?? '';
}

function transitiveAncestors(
  parentsOf: ReadonlyMap<string, readonly string[]>,
): Map<string, string[]> {
  const memo = new Map<string, string[]>();
  const walk = (code: string, path: Set<string>): string[] => {
    const known = memo.get(code);
    if (known) return known;
    const out = new Set<string>();
    for (const p of parentsOf.get(code) ?? []) {
      if (path.has(p) || !parentsOf.has(p)) continue;
      out.add(p);
      path.add(p);
      for (const a of walk(p, path)) out.add(a);
      path.delete(p);
    }
    const list = [...out].sort();
    memo.set(code, list);
    return list;
  };
  for (const code of parentsOf.keys()) walk(code, new Set([code]));
  return memo;
}

export function planFrameworkImport(
  file: CompetenceFrameworkFile,
  current: CurrentFrameworkState,
  usage: ReadonlyMap<string, number>,
  options: PlanOptions,
): FrameworkImportResult {
  const { key, version } = file.framework;
  const reasons: string[] = [];
  const currentByCode = new Map(current.terms.map((t) => [t.code, t]));
  const fileByCode = new Map(file.terms.map((t) => [t.code, t]));
  const courses = (code: string): number => usage.get(code) ?? 0;

  // (a) A URI that belongs to a term of another framework.
  for (const t of file.terms) {
    const owner = t.uri ? current.foreignUris.get(t.uri) : undefined;
    if (owner) {
      reasons.push(`Term ${t.code} has the URI ${t.uri}, which belongs to the term ${owner}.`);
    }
  }

  // (a2) A URI that belongs to a term of this framework which the file does not have:
  // the term stays (obsolete) with its URI and the column is unique.
  const uriOwners = new Map<string, string>();
  for (const c of current.terms) if (c.uri && !fileByCode.has(c.code)) uriOwners.set(c.uri, c.code);
  for (const t of file.terms) {
    const owner = t.uri ? uriOwners.get(t.uri) : undefined;
    if (owner !== undefined) {
      reasons.push(
        `Term ${t.code} has the URI ${t.uri}, which already belongs to term ${owner} of this ` +
          'framework, which stays as an obsolete term; give the new term another URI or keep the code.',
      );
    }
  }

  // (b) Within one version only texts and order may change. Loading another part of a
  // larger source (ESCO collections) also adds, removes and re-links terms, but what
  // the version says about a term stays the same.
  const scopeChanged =
    file.scope != null &&
    current.scope != null &&
    !sameSet(file.scope.collections, current.scope.collections);
  if (current.version !== null && current.version === version) {
    const changes: string[] = [];
    for (const t of file.terms) {
      const cur = currentByCode.get(t.code);
      if (!cur) {
        if (!scopeChanged) changes.push(`term ${t.code} is added`);
        continue;
      }
      const what: string[] = [];
      if (cur.kind !== t.kind) what.push('kind');
      if (cur.assignable !== t.assignable) what.push('assignable');
      if (cur.uri !== t.uri) what.push('uri');
      if (!scopeChanged && !sameSet(cur.parents, t.parents)) what.push('parents');
      const retiredNow = t.replaced_by.length > 0;
      if (!sameList(cur.replaced_by, t.replaced_by) && (retiredNow || cur.status === 'active')) {
        what.push('replaced_by');
      }
      if (!scopeChanged && cur.status === 'obsolete' && !retiredNow) {
        what.push('status (reactivated)');
      }
      if (what.length > 0) changes.push(`term ${t.code}: ${what.join(', ')} changed`);
    }
    for (const cur of current.terms) {
      if (!scopeChanged && cur.status === 'active' && !fileByCode.has(cur.code)) {
        changes.push(`term ${cur.code} is removed`);
      }
    }
    if (changes.length > 0) {
      reasons.push(
        `Version ${version} is already loaded and the file differs from it in more than texts ` +
          `and order (${changes.slice(0, 10).join('; ')}${changes.length > 10 ? `; and ${changes.length - 10} more` : ''}). ` +
          'Adding or removing terms, or changing kind, assignable, uri, parents or replaced_by, ' +
          'needs a new version string.',
      );
    }
  }

  const terms: TermPlan[] = [];
  const parentsOf = new Map<string, string[]>();
  const report: CompetenceImportReport = {
    key,
    version,
    previous_version: current.version,
    created: 0,
    updated: 0,
    unchanged: 0,
    obsoleted: [],
    reactivated: [],
  };

  for (const t of file.terms) {
    const cur = currentByCode.get(t.code);
    const retired = t.replaced_by.length > 0;
    const status: CompetenceTermStatus = retired ? 'obsolete' : 'active';
    parentsOf.set(t.code, t.parents);
    if (!cur) {
      report.created += 1;
      terms.push({
        code: t.code,
        action: 'create',
        file: t,
        status,
        obsolete_since_version: retired ? version : null,
        replaced_by: t.replaced_by,
        fieldsChanged: true,
        edgesChanged: t.parents.length > 0,
        parents: t.parents,
      });
      continue;
    }
    const fieldsChanged =
      !sameJson(cur.label, t.label) ||
      !sameJson(cur.description, t.description) ||
      !sameJson(cur.alt_labels ?? null, t.alt_labels) ||
      cur.kind !== t.kind ||
      cur.assignable !== t.assignable ||
      cur.uri !== t.uri ||
      cur.sort_order !== t.sort_order ||
      !sameList(cur.replaced_by, t.replaced_by);
    const edgesChanged = !sameSet(cur.parents, t.parents);
    let action: TermAction;
    let sinceObsolete = cur.obsolete_since_version;
    if (cur.status === 'active' && retired) {
      action = 'obsolete';
      sinceObsolete = version;
      report.obsoleted.push({
        code: t.code,
        label: t.label as LocalizedLabel,
        replaced_by: t.replaced_by,
        courses: courses(t.code),
      });
    } else if (cur.status === 'obsolete' && !retired) {
      action = 'reactivate';
      sinceObsolete = null;
      report.reactivated.push(t.code);
    } else if (fieldsChanged || edgesChanged) {
      action = 'update';
      report.updated += 1;
    } else {
      action = 'unchanged';
      report.unchanged += 1;
    }
    terms.push({
      code: t.code,
      action,
      file: t,
      status,
      obsolete_since_version: status === 'obsolete' ? sinceObsolete : null,
      replaced_by: t.replaced_by,
      fieldsChanged,
      edgesChanged,
      parents: t.parents,
    });
  }

  // Terms absent from the file: obsolete, never deleted, edges kept.
  const absent = current.terms
    .filter((c) => !fileByCode.has(c.code))
    .sort((a, b) => a.sort_order - b.sort_order || a.code.localeCompare(b.code));
  for (const cur of absent) {
    parentsOf.set(cur.code, cur.parents);
    const becomes = cur.status === 'active';
    if (becomes) {
      report.obsoleted.push({
        code: cur.code,
        label: cur.label,
        replaced_by: cur.replaced_by,
        courses: courses(cur.code),
      });
    }
    terms.push({
      code: cur.code,
      action: becomes ? 'obsolete' : 'keep',
      file: null,
      status: 'obsolete',
      obsolete_since_version: becomes ? version : cur.obsolete_since_version,
      replaced_by: cur.replaced_by,
      fieldsChanged: false,
      edgesChanged: false,
      parents: cur.parents,
    });
  }

  // (c) A term in use would become obsolete. A dry run reports it; a real import refuses.
  const inUse = report.obsoleted.filter((o) => o.courses > 0);
  let unconfirmedObsolete: FrameworkImportPlan['unconfirmedObsolete'] = null;
  if (inUse.length > 0 && !options.confirmObsolete) {
    if (options.dryRun) {
      unconfirmedObsolete = {
        terms: inUse.length,
        courseTags: inUse.reduce((n, o) => n + o.courses, 0),
      };
    } else {
      const list = inUse
        .map(
          (o) =>
            `${o.code} "${labelText(o.label)}" (${o.courses} ${o.courses === 1 ? 'course' : 'courses'})`,
        )
        .join(', ');
      reasons.push(
        `The import would make obsolete ${inUse.length === 1 ? 'a term' : 'terms'} that courses are tagged with: ${list}. ` +
          'Run with --dry-run to see the full report, then repeat with --confirm-obsolete.',
      );
    }
  }

  if (reasons.length > 0) return { ok: false, reasons };

  const labels = new Map<string, LocalizedLabel>();
  for (const c of current.terms) labels.set(c.code, c.label);
  for (const t of file.terms) labels.set(t.code, t.label as LocalizedLabel);
  const obsoleteInUse: ObsoleteInUse[] = terms
    .filter((t) => t.status === 'obsolete' && courses(t.code) > 0)
    .map((t) => ({
      code: t.code,
      label: labels.get(t.code) as LocalizedLabel,
      replaced_by: t.replaced_by,
      courses: courses(t.code),
    }));

  return {
    ok: true,
    firstImport: current.version === null,
    terms,
    ancestors: transitiveAncestors(parentsOf),
    report,
    obsoleteInUse,
    unconfirmedObsolete,
  };
}
