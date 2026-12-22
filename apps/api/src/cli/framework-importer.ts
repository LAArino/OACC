// SPDX-License-Identifier: EUPL-1.2
import type {
  CompetenceFrameworkFile,
  CompetenceImportReport,
  LocalizedLabel,
} from '@oecp/schemas';
import { type Transaction, sql } from 'kysely';
import {
  type CurrentFrameworkState,
  type CurrentTerm,
  type FrameworkImportPlan,
  labelText,
  planFrameworkImport,
} from '../competences/framework-import.js';
import type { Database } from '../db/database.js';
import type { Db } from '../db/db.module.js';
import { type CliOutput, EXIT, type ExitCode } from './program.js';

/** `audit_log.actor_sub` of imports made by this command. */
export const COMPETENCE_IMPORT_ACTOR = 'system:cli';
/** Distance between the `sort_order` of two frameworks on first import. */
const SORT_ORDER_STEP = 10;
const BATCH = 500;
/** Obsoleted terms no course uses, and reactivated terms, listed one by one. */
const UNUSED_LIST_LIMIT = 50;
/** Courses listed under each obsoleted term in use. */
const COURSE_LIST_LIMIT = 10;

interface TaggedCourse {
  organization: string;
  ext_id: string;
}

type Trx = Transaction<Database>;

function chunks<T>(items: readonly T[], size = BATCH): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * The report as stored with the framework and shown in the admin panel: every
 * obsoleted term that courses use, and the first {@link UNUSED_LIST_LIMIT} of the
 * others (dropping an ESCO collection makes hundreds of terms obsolete).
 */
export function storedReport(report: CompetenceImportReport): CompetenceImportReport {
  let left = UNUSED_LIST_LIMIT;
  const obsoleted = report.obsoleted.filter((o) => o.courses > 0 || left-- > 0);
  const reactivated = report.reactivated.slice(0, UNUSED_LIST_LIMIT);
  return {
    ...report,
    obsoleted,
    reactivated,
    ...(obsoleted.length < report.obsoleted.length
      ? { obsoleted_total: report.obsoleted.length }
      : {}),
    ...(reactivated.length < report.reactivated.length
      ? { reactivated_total: report.reactivated.length }
      : {}),
  };
}

/** Options shared by the commands that load a framework. */
export interface FrameworkImportOptions {
  dryRun: boolean;
  /** Allow terms that courses are tagged with to become obsolete. */
  confirmObsolete: boolean;
}

/**
 * Loads a framework, or a new version of it, in one transaction (ADR-0019), for
 * `import-competence-framework` and `import-esco`. Terms are never deleted: those
 * the input no longer has (or retires with `replaced_by`) become obsolete, because
 * courses may be tagged with them. The rules live in {@link planFrameworkImport};
 * this class reads the state, applies the plan and prints the report.
 */
export class FrameworkImporter {
  constructor(private readonly db: Db) {}

  async run(
    file: CompetenceFrameworkFile,
    options: FrameworkImportOptions,
    output: CliOutput,
  ): Promise<ExitCode> {
    const key = file.framework.key;
    const outcome = await this.db.transaction().execute(async (trx) => {
      const { current, usage } = await this.loadState(trx, file);
      const result = planFrameworkImport(file, current, usage, {
        confirmObsolete: options.confirmObsolete,
        dryRun: options.dryRun,
      });
      if (!result.ok) return result;
      const courses = await this.loadCourses(trx, key, result.report);
      if (!options.dryRun) await this.apply(trx, file, current, result);
      return { plan: result, courses };
    });

    if ('reasons' in outcome) {
      output.writeErr(`Refused: nothing was written for framework ${file.framework.key}.\n`);
      for (const reason of outcome.reasons) output.writeErr(`  ${reason}\n`);
      return EXIT.REFUSED;
    }
    this.print(outcome.plan, outcome.courses, options.dryRun, output);
    return EXIT.OK;
  }

  /** Up to {@link COURSE_LIST_LIMIT} tagged courses (+1 to detect more) per obsoleted term in use. */
  private async loadCourses(
    trx: Trx,
    key: string,
    report: CompetenceImportReport,
  ): Promise<Map<string, TaggedCourse[]>> {
    const out = new Map<string, TaggedCourse[]>();
    for (const o of report.obsoleted) {
      if (o.courses === 0) continue;
      const rows = await trx
        .selectFrom('course_competences as cc')
        .innerJoin('competence_terms as t', 't.id', 'cc.term_id')
        .innerJoin('courses as c', 'c.id', 'cc.course_id')
        .innerJoin('organizations as org', 'org.id', 'c.organization_id')
        .select(['org.slug as organization', 'c.ext_id as ext_id'])
        .where('t.framework_key', '=', key)
        .where('t.code', '=', o.code)
        .orderBy('org.slug')
        .orderBy('c.ext_id')
        .limit(COURSE_LIST_LIMIT)
        .execute();
      out.set(o.code, rows);
    }
    return out;
  }

  private async loadState(
    trx: Trx,
    file: CompetenceFrameworkFile,
  ): Promise<{ current: CurrentFrameworkState; usage: Map<string, number> }> {
    const key = file.framework.key;
    const framework = await trx
      .selectFrom('competence_frameworks')
      .select(['version', 'scope'])
      .where('key', '=', key)
      .forUpdate()
      .executeTakeFirst();
    const rows = await trx
      .selectFrom('competence_terms')
      .select([
        'id',
        'code',
        'uri',
        'kind',
        'assignable',
        'label',
        'description',
        'alt_labels',
        'status',
        'obsolete_since_version',
        'replaced_by',
        'sort_order',
      ])
      .where('framework_key', '=', key)
      .execute();
    const codeById = new Map(rows.map((r) => [r.id, r.code]));
    const edges = await trx
      .selectFrom('competence_term_broader as b')
      .innerJoin('competence_terms as t', 't.id', 'b.term_id')
      .select(['b.term_id', 'b.broader_id'])
      .where('t.framework_key', '=', key)
      .execute();
    const parents = new Map<string, string[]>();
    for (const e of edges) {
      const code = codeById.get(e.term_id);
      const parent = codeById.get(e.broader_id);
      if (code === undefined || parent === undefined) continue;
      parents.set(code, [...(parents.get(code) ?? []), parent]);
    }
    const terms: CurrentTerm[] = rows.map((r) => ({
      code: r.code,
      uri: r.uri,
      kind: r.kind,
      assignable: r.assignable,
      label: r.label,
      description: r.description,
      alt_labels: r.alt_labels,
      status: r.status,
      obsolete_since_version: r.obsolete_since_version,
      replaced_by: r.replaced_by,
      sort_order: r.sort_order,
      parents: parents.get(r.code) ?? [],
    }));

    const uris = file.terms.flatMap((t) => (t.uri ? [t.uri] : []));
    const foreignUris = new Map<string, string>();
    for (const part of chunks(uris)) {
      const found = await trx
        .selectFrom('competence_terms')
        .select(['uri', 'framework_key', 'code'])
        .where('uri', 'in', part)
        .where('framework_key', '<>', key)
        .execute();
      for (const f of found) foreignUris.set(f.uri as string, `${f.framework_key}:${f.code}`);
    }

    const used = await trx
      .selectFrom('course_competences as cc')
      .innerJoin('competence_terms as t', 't.id', 'cc.term_id')
      .select(['t.code', sql<string>`count(*)`.as('n')])
      .where('t.framework_key', '=', key)
      .groupBy('t.code')
      .execute();
    const usage = new Map(used.map((u) => [u.code, Number(u.n)]));

    return {
      current: {
        version: framework?.version ?? null,
        scope: framework?.scope ?? null,
        terms,
        foreignUris,
      },
      usage,
    };
  }

  private async apply(
    trx: Trx,
    file: CompetenceFrameworkFile,
    current: CurrentFrameworkState,
    plan: FrameworkImportPlan,
  ): Promise<void> {
    const { framework } = file;
    const key = framework.key;
    const version = framework.version;
    const header = {
      version,
      title: framework.title,
      source_url: framework.source_url,
      licence: framework.licence,
      attribution: framework.attribution,
      scope: file.scope ?? null,
      last_import_report: storedReport(plan.report),
    };
    if (plan.firstImport) {
      const top = await trx
        .selectFrom('competence_frameworks')
        .select(sql<number | null>`max(sort_order)`.as('max'))
        .executeTakeFirst();
      await trx
        .insertInto('competence_frameworks')
        .values({
          key,
          ...header,
          enabled: false,
          filterable: false,
          show_as_tag: false,
          sort_order: top?.max == null ? 0 : top.max + SORT_ORDER_STEP,
          imported_at: sql`now()` as never,
        })
        .execute();
    } else {
      await trx
        .updateTable('competence_frameworks')
        .set({ ...header, imported_at: sql`now()` as never })
        .where('key', '=', key)
        .execute();
    }

    // Ids of the existing terms.
    const ids = new Map<string, string>();
    const existing = await trx
      .selectFrom('competence_terms')
      .select(['id', 'code', 'ancestor_ids'])
      .where('framework_key', '=', key)
      .execute();
    const storedAncestors = new Map<string, string[]>();
    for (const r of existing) {
      ids.set(r.code, r.id);
      storedAncestors.set(r.code, r.ancestor_ids);
    }

    // Terms. A URI is unique over all terms: clear those that change first, so that
    // no intermediate state (a swap, or a new term taking a freed URI) violates it.
    const uriOf = new Map(current.terms.map((t) => [t.code, t.uri]));
    const uriChanges = plan.terms.filter(
      (t) => t.file !== null && t.action !== 'create' && (uriOf.get(t.code) ?? null) !== t.file.uri,
    );
    for (const part of chunks(uriChanges)) {
      await trx
        .updateTable('competence_terms')
        .set({ uri: null })
        .where(
          'id',
          'in',
          part.map((t) => ids.get(t.code) as string),
        )
        .execute();
    }
    const creates = plan.terms.filter((t) => t.action === 'create');
    for (const part of chunks(creates)) {
      const inserted = await trx
        .insertInto('competence_terms')
        .values(
          part.map((t) => {
            const f = t.file!;
            return {
              framework_key: key,
              code: t.code,
              uri: f.uri,
              kind: f.kind,
              assignable: f.assignable,
              label: f.label as LocalizedLabel,
              description: f.description as LocalizedLabel | null,
              alt_labels: f.alt_labels,
              status: t.status,
              since_version: version,
              obsolete_since_version: t.obsolete_since_version,
              replaced_by: t.replaced_by,
              sort_order: f.sort_order,
            };
          }),
        )
        .returning(['id', 'code'])
        .execute();
      for (const r of inserted) ids.set(r.code, r.id);
    }
    // Set-based: a new ESCO version touches thousands of terms.
    const changed = plan.terms.filter(
      (t) => t.action !== 'create' && t.action !== 'unchanged' && t.action !== 'keep',
    );
    const statuses = changed.map((t) => ({
      id: ids.get(t.code) as string,
      status: t.status,
      obsolete_since_version: t.obsolete_since_version,
    }));
    for (const part of chunks(statuses)) {
      await sql`UPDATE competence_terms t
        SET status = v.status, obsolete_since_version = v.obsolete_since_version
        FROM jsonb_to_recordset(${JSON.stringify(part)}::jsonb)
          AS v(id uuid, status text, obsolete_since_version text)
        WHERE t.id = v.id`.execute(trx);
    }
    const fields = changed.flatMap((t) =>
      t.file === null
        ? []
        : [
            {
              id: ids.get(t.code) as string,
              label: t.file.label,
              description: t.file.description,
              alt_labels: t.file.alt_labels,
              kind: t.file.kind,
              assignable: t.file.assignable,
              uri: t.file.uri,
              sort_order: t.file.sort_order,
              replaced_by: t.replaced_by,
            },
          ],
    );
    for (const part of chunks(fields)) {
      // A JSON null in a jsonb column of the record set is the JSON value null, not NULL.
      await sql`UPDATE competence_terms t
        SET label = v.label, description = nullif(v.description, 'null'::jsonb),
          alt_labels = nullif(v.alt_labels, 'null'::jsonb), kind = v.kind,
          assignable = v.assignable, uri = v.uri, sort_order = v.sort_order,
          replaced_by = v.replaced_by
        FROM jsonb_to_recordset(${JSON.stringify(part)}::jsonb)
          AS v(id uuid, label jsonb, description jsonb, alt_labels jsonb, kind text,
               assignable boolean, uri text, sort_order integer, replaced_by text[])
        WHERE t.id = v.id`.execute(trx);
    }

    // Broader edges of the terms in the file.
    const changedEdges = plan.terms.filter((t) => t.file !== null && t.edgesChanged);
    for (const part of chunks(changedEdges)) {
      await trx
        .deleteFrom('competence_term_broader')
        .where(
          'term_id',
          'in',
          part.map((t) => ids.get(t.code) as string),
        )
        .execute();
    }
    const edgeRows = changedEdges.flatMap((t) =>
      t.parents.map((p) => ({
        term_id: ids.get(t.code) as string,
        broader_id: ids.get(p) as string,
      })),
    );
    for (const part of chunks(edgeRows)) {
      await trx.insertInto('competence_term_broader').values(part).execute();
    }

    // Ancestors, for every term of the framework.
    const ancestorRows = [...plan.ancestors].flatMap(([code, ancestors]) => {
      const want = ancestors.map((a) => ids.get(a) as string).sort();
      const have = [...(storedAncestors.get(code) ?? [])].sort();
      if (want.length === have.length && want.every((v, i) => v === have[i])) return [];
      return [{ id: ids.get(code) as string, ancestor_ids: want }];
    });
    for (const part of chunks(ancestorRows)) {
      await sql`UPDATE competence_terms t SET ancestor_ids = v.ancestor_ids
        FROM jsonb_to_recordset(${JSON.stringify(part)}::jsonb) AS v(id uuid, ancestor_ids uuid[])
        WHERE t.id = v.id`.execute(trx);
    }

    const r = plan.report;
    await trx
      .insertInto('audit_log')
      .values({
        actor_sub: COMPETENCE_IMPORT_ACTOR,
        action: 'competence_framework.import',
        entity_type: 'competence_framework',
        entity_id: null,
        changes: {
          key,
          version,
          previous_version: current.version,
          dry_run: false,
          ...(file.scope ? { scope: file.scope } : {}),
          created: r.created,
          updated: r.updated,
          unchanged: r.unchanged,
          obsoleted: r.obsoleted.length,
          reactivated: r.reactivated.length,
        },
      })
      .execute();
  }

  private print(
    plan: FrameworkImportPlan,
    courses: ReadonlyMap<string, TaggedCourse[]>,
    dryRun: boolean,
    output: CliOutput,
  ): void {
    const r: CompetenceImportReport = plan.report;
    const from = r.previous_version === null ? 'first import' : `from ${r.previous_version}`;
    output.writeOut(
      `${dryRun ? 'dry run: ' : ''}competence framework ${r.key} ${r.version} (${from}): ` +
        `created ${r.created}, updated ${r.updated}, unchanged ${r.unchanged}, ` +
        `obsoleted ${r.obsoleted.length}, reactivated ${r.reactivated.length}` +
        `${dryRun ? ', nothing written' : ''}\n`,
    );
    let unusedLeft = UNUSED_LIST_LIMIT;
    let unusedMore = 0;
    for (const o of r.obsoleted) {
      if (o.courses === 0 && unusedLeft-- <= 0) {
        unusedMore += 1;
        continue;
      }
      const by = o.replaced_by.length > 0 ? `, replaced by ${o.replaced_by.join(', ')}` : '';
      output.writeOut(
        `obsoleted    ${o.code}  ${labelText(o.label)} (${o.courses} ${o.courses === 1 ? 'course' : 'courses'}${by || ', no replacement named'})\n`,
      );
      const list = courses.get(o.code) ?? [];
      for (const c of list) output.writeOut(`               ${c.organization} ${c.ext_id}\n`);
      if (o.courses > list.length) {
        output.writeOut(`               and ${o.courses - list.length} more\n`);
      }
    }
    if (unusedMore > 0) {
      output.writeOut(`obsoleted    and ${unusedMore} more that no course uses\n`);
    }
    for (const code of r.reactivated.slice(0, UNUSED_LIST_LIMIT)) {
      output.writeOut(`reactivated  ${code}\n`);
    }
    if (r.reactivated.length > UNUSED_LIST_LIMIT) {
      output.writeOut(`reactivated  and ${r.reactivated.length - UNUSED_LIST_LIMIT} more\n`);
    }
    if (plan.unconfirmedObsolete) {
      const { terms, courseTags } = plan.unconfirmedObsolete;
      output.writeOut(
        `notice: the real import will be refused unless --confirm-obsolete is given ` +
          `(${terms} ${terms === 1 ? 'term' : 'terms'}, ${courseTags} course ${courseTags === 1 ? 'tag' : 'tags'})\n`,
      );
    }
    if (plan.obsoleteInUse.length > 0) {
      output.writeOut(`obsolete terms still used by courses: ${plan.obsoleteInUse.length}\n`);
      for (const o of plan.obsoleteInUse) {
        const by = o.replaced_by.length > 0 ? `, replaced by ${o.replaced_by.join(', ')}` : '';
        output.writeOut(
          `in use       ${o.code}  ${labelText(o.label)} (${o.courses} ${o.courses === 1 ? 'course' : 'courses'}${by})\n`,
        );
      }
    }
  }
}
