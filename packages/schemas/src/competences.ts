// SPDX-License-Identifier: EUPL-1.2
/**
 * Competence frameworks (ADR-0019, decision 32). A deployment loads versioned
 * vocabularies (GreenComp, DigComp…) from files into PostgreSQL; the alliance
 * administrator switches each one on; courses are tagged with the terms they
 * develop, referred to as `<framework>:<code>` (for example `greencomp:1.1`).
 *
 * Browser-safe and dependency-free apart from Zod: the CSV console checks the
 * `competences` column with the frameworks of the admin reference, the server
 * with those of the database, both through {@link checkCompetenceReferences}.
 * Issue messages are stable error codes.
 *
 * Not to be confused with the alliance attribute `competence_framework` of the
 * default seed (ADR-0012), which names the framework a course follows.
 */
import { z } from 'zod';
import type { ErrorCode } from './error-codes.js';
import { httpsUrl, LANGUAGE_TAG_PATTERN, localizedLabel } from './primitives.js';

/** DDL `competence_frameworks.key`; the part of a reference before the colon. */
export const COMPETENCE_FRAMEWORK_KEY_PATTERN = /^[a-z][a-z0-9_]{1,39}$/;
/** DDL `competence_terms.code`: no colon, no `|` (the CSV separator), no spaces. */
export const COMPETENCE_CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
/** `<framework>:<code>`; groups 1 and 2 are the key and the code. */
export const COMPETENCE_REFERENCE_PATTERN =
  /^([a-z][a-z0-9_]{1,39}):([A-Za-z0-9][A-Za-z0-9._-]{0,99})$/;
/** Tags per course, over all frameworks. */
export const COMPETENCES_MAX_PER_COURSE = 200;
/** Frameworks listed whole (terms included) in reference data; larger ones are searched. */
export const COMPETENCE_FRAMEWORK_LISTED_TERMS_MAX = 200;
/** Terms of one framework file. */
export const COMPETENCE_FRAMEWORK_FILE_TERMS_MAX = 20_000;

/** Facet entries of a framework that is searched instead of listed: the terms most used. */
export const COMPETENCE_FACET_TOP_TERMS = 20;

export const COMPETENCE_TERM_KINDS = ['area', 'competence', 'skill', 'knowledge', 'group'] as const;
export const competenceTermKind = z.enum(COMPETENCE_TERM_KINDS);
export type CompetenceTermKind = z.infer<typeof competenceTermKind>;

export const COMPETENCE_TERM_STATUSES = ['active', 'obsolete'] as const;
export const competenceTermStatus = z.enum(COMPETENCE_TERM_STATUSES);
export type CompetenceTermStatus = z.infer<typeof competenceTermStatus>;

/** Kinds a course may be tagged with unless the file says otherwise. */
const ASSIGNABLE_BY_DEFAULT: ReadonlySet<CompetenceTermKind> = new Set([
  'competence',
  'skill',
  'knowledge',
]);

export const competenceFrameworkKey = z.string().regex(COMPETENCE_FRAMEWORK_KEY_PATTERN);
export const competenceCode = z.string().regex(COMPETENCE_CODE_PATTERN);
/** A stored reference: `<framework>:<code>`. */
export const competenceReference = z.string().regex(COMPETENCE_REFERENCE_PATTERN, {
  error: 'oecp.content.unknown_competence',
});
/** URI of a term: accepted on input instead of a reference. */
export const competenceUri = z
  .string()
  .max(500)
  .regex(/^https?:\/\/[^\s|]+$/);

/**
 * A reference as written by whoever tags: `<framework>:<code>` or a term's URI.
 * {@link checkCompetenceReferences} resolves both to the stored form.
 */
export const competenceInputReference = z
  .string()
  .min(1, { error: 'oecp.content.unknown_competence' })
  .max(500, { error: 'oecp.content.unknown_competence' });

/**
 * `competences` of a canonical course or of a form payload. Absent: the course's
 * tags are left untouched; a list (even empty) replaces the tags of the enabled
 * frameworks.
 */
export const courseCompetences = z
  .array(competenceInputReference)
  .max(COMPETENCES_MAX_PER_COURSE, { error: 'oecp.content.invalid_value' });
export type CourseCompetences = z.infer<typeof courseCompetences>;

export function competenceRef(framework: string, code: string): string {
  return `${framework}:${code}`;
}

/** Splits `<framework>:<code>`; null when the text is not a reference. */
export function parseCompetenceRef(text: string): { framework: string; code: string } | null {
  const match = COMPETENCE_REFERENCE_PATTERN.exec(text);
  return match ? { framework: match[1] as string, code: match[2] as string } : null;
}

// ---------------------------------------------------------------------------
// ESCO (`import-esco`): the skills pillar, by collections and languages
// ---------------------------------------------------------------------------

/** Key of the framework `import-esco` loads. */
export const ESCO_FRAMEWORK_KEY = 'esco';

/**
 * Collections of the ESCO skills pillar an alliance can load, and the last
 * segment of the concept scheme that marks their members in the `inScheme`
 * column of the official package. `all` is the whole pillar.
 */
export const ESCO_COLLECTION_SCHEMES = {
  digital: '6c930acd-c104-4ece-acf7-f44fd7333036',
  digcomp: 'digcomp',
  green: 'green',
  language: 'skill-language-groups',
  research: 'research',
  transversal: 'skill-transversal-groups',
  all: 'member-skills',
} as const;
export type EscoCollection = keyof typeof ESCO_COLLECTION_SCHEMES;
export const ESCO_COLLECTIONS = Object.keys(ESCO_COLLECTION_SCHEMES) as EscoCollection[];

/** Languages ESCO is published in (v1.2.1), as its packages name them. */
export const ESCO_LANGUAGES = [
  ...['ar', 'bg', 'cs', 'da', 'de', 'el', 'en', 'es', 'et', 'fi', 'fr', 'ga', 'hr', 'hu'],
  ...['is', 'it', 'lt', 'lv', 'mt', 'nl', 'no', 'pl', 'pt', 'ro', 'sk', 'sl', 'sv', 'uk'],
] as const;

/** DDL `competence_frameworks.scope`: the part of a larger source that is loaded. */
export const competenceFrameworkScope = z.strictObject({
  collections: z.array(z.string()).min(1),
  /** English always included. */
  languages: z.array(z.string()).min(1),
});
export type CompetenceFrameworkScope = z.infer<typeof competenceFrameworkScope>;

/** Frameworks whose competences an ESCO collection repeats, in whole or for the most part. */
const ESCO_OVERLAPS: Readonly<Record<string, EscoCollection>> = {
  digcomp: 'digcomp',
  researchcomp: 'research',
};

/**
 * Pairs of enabled frameworks that offer nearly the same competences: ESCO and
 * another one whose collection is loaded (ADR-0019). By key, each with the other.
 */
export function overlappingFrameworks(
  frameworks: readonly { key: string; enabled: boolean; scope: CompetenceFrameworkScope | null }[],
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const enabled = frameworks.filter((f) => f.enabled);
  const collections = enabled.find((f) => f.key === ESCO_FRAMEWORK_KEY)?.scope?.collections ?? [];
  const same = enabled
    .filter((f) => {
      const collection = ESCO_OVERLAPS[f.key];
      return collection && (collections.includes(collection) || collections.includes('all'));
    })
    .map((f) => f.key);
  if (same.length === 0) return out;
  out.set(ESCO_FRAMEWORK_KEY, same);
  for (const key of same) out.set(key, [ESCO_FRAMEWORK_KEY]);
  return out;
}

// ---------------------------------------------------------------------------
// Framework files (`apps/api/db/frameworks/<key>.json`, or an alliance's own)
// ---------------------------------------------------------------------------

/**
 * How a framework is credited in the portal (a licence condition of CC BY 4.0
 * and of the Commission's reuse policy): `text` names the work and its owner,
 * `licence_url` links the licence, `changes` says what OACC did to the source
 * (for example that the labels were transcribed from the official PDF).
 */
export const competenceAttribution = z.strictObject({
  text: localizedLabel,
  licence_url: httpsUrl.nullable().default(null),
  changes: localizedLabel.nullable().default(null),
});
export type CompetenceAttribution = z.infer<typeof competenceAttribution>;

/** SPDX identifier or `LicenseRef-…`. */
export const competenceLicence = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9.+-]{0,79}$/, { error: 'Not an SPDX licence identifier' });

export const competenceFrameworkFileHeader = z.strictObject({
  key: competenceFrameworkKey,
  version: z.string().trim().min(1).max(40),
  title: localizedLabel,
  source_url: httpsUrl,
  licence: competenceLicence,
  attribution: competenceAttribution,
});
export type CompetenceFrameworkFileHeader = z.infer<typeof competenceFrameworkFileHeader>;

/** Alternative names per language: matched by the term search, never shown. */
export const competenceAltLabels = z.record(
  z.string().regex(LANGUAGE_TAG_PATTERN),
  z.array(z.string().min(1).max(500)).max(500),
);
export type CompetenceAltLabels = z.infer<typeof competenceAltLabels>;

const fileTerm = z
  .strictObject({
    code: competenceCode,
    /** Code of the broader term; `parents` when there is more than one. */
    parent: competenceCode.nullable().optional(),
    parents: z.array(competenceCode).max(20).optional(),
    kind: competenceTermKind,
    /** Whether a course may be tagged with it; by default areas and groups are not. */
    assignable: z.boolean().optional(),
    uri: competenceUri.nullable().optional(),
    label: localizedLabel,
    /** The official definition, one or two sentences. */
    description: localizedLabel.nullable().optional(),
    /** Other names of the term, for the term search only. */
    alt_labels: competenceAltLabels.nullable().optional(),
    /**
     * Present on a term this version retires: the codes that take over from it.
     * The term is imported as obsolete (as a term absent from the file is) and
     * the import report lists the replacements.
     */
    replaced_by: z.array(competenceCode).min(1).max(20).optional(),
  })
  .superRefine((t, ctx) => {
    if (t.parent != null && t.parents !== undefined) {
      ctx.addIssue({ code: 'custom', path: ['parents'], message: 'Give parent or parents' });
    }
  });

/** One term of a framework file, with defaults resolved. */
export interface CompetenceFileTerm {
  code: string;
  /** Codes of the broader terms (empty for a top-level term). */
  parents: string[];
  kind: CompetenceTermKind;
  assignable: boolean;
  uri: string | null;
  label: Record<string, string>;
  description: Record<string, string> | null;
  alt_labels: CompetenceAltLabels | null;
  /** Empty unless this version retires the term. */
  replaced_by: string[];
  /** Position in the file. */
  sort_order: number;
}

export interface CompetenceFrameworkFile {
  framework: CompetenceFrameworkFileHeader;
  /** What was loaded of a source larger than the framework (ESCO); absent for a file. */
  scope?: CompetenceFrameworkScope | null;
  terms: CompetenceFileTerm[];
}

/**
 * A framework file: `{"$comment", "framework": {...}, "terms": [...]}`. Checks
 * that codes and URIs are unique, that parents and replacements exist in the
 * file, that no term is its own ancestor, and that a retired term (one with
 * `replaced_by`) is neither a parent nor a replacement of another.
 */
export const competenceFrameworkFile = z
  .strictObject({
    $comment: z.union([z.string(), z.array(z.string())]).optional(),
    framework: competenceFrameworkFileHeader,
    terms: z.array(fileTerm).min(1).max(COMPETENCE_FRAMEWORK_FILE_TERMS_MAX),
  })
  .superRefine((file, ctx) => {
    const byCode = new Map<string, number>();
    const uris = new Set<string>();
    file.terms.forEach((t, i) => {
      if (byCode.has(t.code)) {
        ctx.addIssue({
          code: 'custom',
          path: ['terms', i, 'code'],
          message: `Duplicate code ${t.code}`,
        });
      } else {
        byCode.set(t.code, i);
      }
      if (t.uri) {
        if (uris.has(t.uri)) {
          ctx.addIssue({
            code: 'custom',
            path: ['terms', i, 'uri'],
            message: `Duplicate URI ${t.uri}`,
          });
        }
        uris.add(t.uri);
      }
    });
    const parentsOf = (i: number): string[] => {
      const t = file.terms[i];
      if (!t) return [];
      return t.parents ?? (t.parent != null ? [t.parent] : []);
    };
    const retired = (code: string): boolean => {
      const i = byCode.get(code);
      return i !== undefined && file.terms[i]?.replaced_by !== undefined;
    };
    file.terms.forEach((t, i) => {
      const parents = parentsOf(i);
      const key = t.parents ? 'parents' : 'parent';
      if (new Set(parents).size !== parents.length) {
        ctx.addIssue({ code: 'custom', path: ['terms', i, key], message: 'Duplicate parent' });
      }
      for (const p of parents) {
        if (p === t.code || !byCode.has(p)) {
          ctx.addIssue({
            code: 'custom',
            path: ['terms', i, key],
            message: `Unknown parent ${p}`,
          });
        } else if (retired(p) && t.replaced_by === undefined) {
          ctx.addIssue({
            code: 'custom',
            path: ['terms', i, key],
            message: `Parent ${p} is retired`,
          });
        }
      }
      for (const r of t.replaced_by ?? []) {
        if (r === t.code || !byCode.has(r) || retired(r)) {
          ctx.addIssue({
            code: 'custom',
            path: ['terms', i, 'replaced_by'],
            message: `Replacement ${r} is not a current term of the file`,
          });
        }
      }
    });
    // Cycles: walk up from each term; a framework is a forest (or a DAG for ESCO).
    const state = new Map<number, 'open' | 'done'>();
    const visit = (i: number): boolean => {
      if (state.get(i) === 'done') return true;
      if (state.get(i) === 'open') return false;
      state.set(i, 'open');
      for (const p of parentsOf(i)) {
        const pi = byCode.get(p);
        if (pi !== undefined && pi !== i && !visit(pi)) return false;
      }
      state.set(i, 'done');
      return true;
    };
    file.terms.forEach((t, i) => {
      if (!visit(i)) {
        ctx.addIssue({
          code: 'custom',
          path: ['terms', i, 'parent'],
          message: `Term ${t.code} is its own ancestor`,
        });
      }
    });
  })
  .transform((file): CompetenceFrameworkFile => ({
    framework: file.framework,
    terms: file.terms.map((t, i) => ({
      code: t.code,
      parents: t.parents ?? (t.parent != null ? [t.parent] : []),
      kind: t.kind,
      assignable: t.assignable ?? ASSIGNABLE_BY_DEFAULT.has(t.kind),
      uri: t.uri ?? null,
      label: t.label,
      description: t.description ?? null,
      alt_labels: t.alt_labels ?? null,
      replaced_by: t.replaced_by ?? [],
      sort_order: i,
    })),
  }));
export type CompetenceFrameworkFileInput = z.input<typeof competenceFrameworkFile>;

// ---------------------------------------------------------------------------
// Checking references (form, CSV, harvest): shared by the browser and the writer
// ---------------------------------------------------------------------------

/** What the check needs to know about a term. */
export interface CompetenceIndexTerm {
  code: string;
  uri: string | null;
  assignable: boolean;
  status: CompetenceTermStatus;
}

/** A loaded framework, enabled or not, with all its terms (obsolete ones included). */
export interface CompetenceIndexFramework {
  key: string;
  enabled: boolean;
  terms: readonly CompetenceIndexTerm[];
  /**
   * False when `terms` does not hold every term (the browser and a framework that is
   * searched, such as ESCO): a reference to an absent term is then accepted as
   * written and the server decides. Complete when absent.
   */
  complete?: boolean;
}

export interface CompetenceReferenceError {
  /** Position in the input list. */
  index: number;
  code: ErrorCode;
  /** The offending reference. */
  detail: string;
}

export type CompetenceReferencesResult =
  { ok: true; value: string[] } | { ok: false; errors: CompetenceReferenceError[] };

const isUri = (text: string): boolean => competenceUri.safeParse(text).success;
const UNKNOWN: ErrorCode = 'oecp.content.unknown_competence';
const NOT_ASSIGNABLE: ErrorCode = 'oecp.content.competence_not_assignable';
const OBSOLETE: ErrorCode = 'oecp.content.obsolete_competence';
const DISABLED: ErrorCode = 'oecp.content.competence_framework_disabled';

/**
 * Checks the `competences` of a course against the loaded frameworks and
 * returns them in the stored form (`<framework>:<code>`, URIs resolved,
 * duplicates dropped, in the order of the frameworks given and of their terms).
 *
 * - not a reference or a URI, a framework that is not loaded, a code or URI no
 *   loaded term has → `oecp.content.unknown_competence`;
 * - a term of a framework that is not enabled →
 *   `oecp.content.competence_framework_disabled`;
 * - a term that is not assignable (an area) →
 *   `oecp.content.competence_not_assignable`;
 * - an obsolete term → `oecp.content.obsolete_competence`, unless it is in
 *   `existing` (a tag the course already has is kept). Without `existing` (the
 *   browser does not know the course) obsolete terms are not reported.
 *
 * With an enabled framework whose terms are not all given (`complete: false`), a
 * reference to a term of it that is absent, or a URI no given term has, is accepted
 * as written.
 */
export function checkCompetenceReferences(
  input: readonly string[],
  frameworks: readonly CompetenceIndexFramework[],
  existing?: readonly string[],
): CompetenceReferencesResult {
  const byRef = new Map<
    string,
    { framework: CompetenceIndexFramework; term: CompetenceIndexTerm }
  >();
  const byUri = new Map<string, string>();
  const rank = new Map<string, number>();
  for (const framework of frameworks) {
    for (const term of framework.terms) {
      const ref = competenceRef(framework.key, term.code);
      rank.set(ref, rank.size);
      byRef.set(ref, { framework, term });
      if (term.uri) byUri.set(term.uri, ref);
    }
  }
  const loaded = new Set(frameworks.map((f) => f.key));
  const incomplete = new Set(
    frameworks.filter((f) => f.enabled && f.complete === false).map((f) => f.key),
  );
  const kept = existing ? new Set(existing) : null;
  const errors: CompetenceReferenceError[] = [];
  const value = new Set<string>();
  input.forEach((raw, index) => {
    const text = raw.trim();
    const parsed = parseCompetenceRef(text);
    const ref = parsed ? text : byUri.get(text);
    const found = ref === undefined ? undefined : byRef.get(ref);
    if (!found || ref === undefined) {
      if (parsed ? incomplete.has(parsed.framework) : incomplete.size > 0 && isUri(text)) {
        if (!rank.has(text)) rank.set(text, rank.size);
        value.add(text);
        return;
      }
      const disabled =
        parsed !== null &&
        loaded.has(parsed.framework) &&
        !frameworks.find((f) => f.key === parsed.framework)?.enabled;
      errors.push({ index, code: disabled ? DISABLED : UNKNOWN, detail: text });
      return;
    }
    if (!found.framework.enabled) {
      errors.push({ index, code: DISABLED, detail: text });
    } else if (!found.term.assignable) {
      errors.push({ index, code: NOT_ASSIGNABLE, detail: text });
    } else if (found.term.status === 'obsolete' && kept !== null && !kept.has(ref)) {
      errors.push({ index, code: OBSOLETE, detail: text });
    } else {
      value.add(ref);
    }
  });
  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: [...value].sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0)),
  };
}

/**
 * Reads a `competences` CSV cell: references separated by `|`, spaces around
 * them dropped. Empty → `[]` (the course's tags of enabled frameworks are
 * removed).
 */
export function splitCompetenceCell(cell: string): string[] {
  return [
    ...new Set(
      cell
        .split('|')
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  ];
}

// ---------------------------------------------------------------------------
// Public API (`/api/public/v1`) and OEAPI read API (`ext.oecp.competences`)
// ---------------------------------------------------------------------------

/** A tag of a course. */
export const publicCompetence = z.strictObject({
  /** Framework key (`greencomp`). */
  framework: z.string(),
  code: z.string(),
  uri: z.string().nullable(),
  label: localizedLabel,
  /** `obsolete`: the current version of the framework no longer has the term. */
  status: competenceTermStatus,
});
export type PublicCompetence = z.infer<typeof publicCompetence>;

/** A term of a framework listed in reference data. */
export const publicCompetenceTerm = z.strictObject({
  code: z.string(),
  kind: competenceTermKind,
  /** Whether courses are tagged with it; an area is not, but filters by its competences. */
  assignable: z.boolean(),
  /** Codes of the broader terms; empty for a top-level term. */
  parents: z.array(z.string()),
  uri: z.string().nullable(),
  label: localizedLabel,
  description: localizedLabel.nullable(),
});
export type PublicCompetenceTerm = z.infer<typeof publicCompetenceTerm>;

/** An enabled framework, in `GET /api/public/v1/reference`. */
export const publicCompetenceFramework = z.strictObject({
  key: z.string(),
  version: z.string(),
  title: localizedLabel,
  source_url: z.string(),
  /** SPDX identifier or `LicenseRef-…`. */
  licence: z.string(),
  /** To be shown wherever the framework's terms are shown. */
  attribution: competenceAttribution,
  /** Offered as a `competence=<framework>:<code>` filter with a facet. */
  filterable: z.boolean(),
  /** Its tags are shown on course cards and pages. */
  show_as_tag: z.boolean(),
  sort_order: z.int(),
  /** Number of active terms of the framework. */
  term_count: z.int().min(0),
  /**
   * Active terms in display order (areas before their competences). Not listed
   * (empty, with `term_count` above zero) for ESCO and for any framework of more
   * than 200 terms, whose terms are searched instead (`GET /competences`).
   */
  terms: z.array(publicCompetenceTerm),
});
export type PublicCompetenceFramework = z.infer<typeof publicCompetenceFramework>;

/** A term found by `GET /api/public/v1/competences`. */
export const publicCompetenceSearchItem = publicCompetenceTerm.extend({
  /** Framework key; the filter value is `<framework>:<code>`. */
  framework: z.string(),
  /** `obsolete` only for a term asked for by `ref`. */
  status: competenceTermStatus,
});
export type PublicCompetenceSearchItem = z.infer<typeof publicCompetenceSearchItem>;

/** `GET /api/public/v1/competences`: best match first, or in the order of `ref`. */
export const competenceSearchResponse = z.strictObject({
  items: z.array(publicCompetenceSearchItem),
});
export type CompetenceSearchResponse = z.infer<typeof competenceSearchResponse>;

/** Facet count of a term: for an area, the courses tagged with any of its competences. */
export const competenceFacetCount = z.strictObject({
  /** Term code; the filter value is `<framework>:<code>`. */
  value: z.string(),
  count: z.int().min(1),
  label: localizedLabel,
});
export type CompetenceFacetCount = z.infer<typeof competenceFacetCount>;

/** A tag in `ext.oecp.competences` of the OEAPI read API. */
export const oeapiCompetence = z.strictObject({
  framework: z.string(),
  frameworkVersion: z.string(),
  code: z.string(),
  uri: z.string().nullable(),
  label: localizedLabel,
  status: competenceTermStatus,
});
export type OeapiCompetence = z.infer<typeof oeapiCompetence>;

// ---------------------------------------------------------------------------
// Admin API
// ---------------------------------------------------------------------------

/** A term in the admin reference (form and CSV console): obsolete ones included. */
export const adminCompetenceTerm = publicCompetenceTerm.extend({ status: competenceTermStatus });
export type AdminCompetenceTerm = z.infer<typeof adminCompetenceTerm>;

/**
 * A loaded framework in the admin reference. Disabled frameworks are listed too
 * (the form skips them), so that the browser check answers as the server does.
 * `terms` holds the terms of frameworks small enough to be listed; a larger
 * framework is searched instead (`searched`).
 */
export const adminCompetenceFrameworkReference = z.strictObject({
  key: z.string(),
  version: z.string(),
  title: localizedLabel,
  enabled: z.boolean(),
  sort_order: z.int(),
  /**
   * Whether `terms` is empty because the framework is searched instead of listed
   * (ESCO, or more than 200 terms).
   */
  searched: z.boolean(),
  terms: z.array(adminCompetenceTerm),
});
export type AdminCompetenceFrameworkReference = z.infer<typeof adminCompetenceFrameworkReference>;

/** {@link adminCompetenceFrameworkReference} list → what {@link checkCompetenceReferences} takes. */
export function competenceIndex(
  frameworks: readonly (Pick<AdminCompetenceFrameworkReference, 'key' | 'enabled' | 'terms'> & {
    searched?: boolean;
  })[],
): CompetenceIndexFramework[] {
  return frameworks.map((f) => ({
    key: f.key,
    enabled: f.enabled,
    ...(f.searched ? { complete: false } : {}),
    terms: f.terms.map((t) => ({
      code: t.code,
      uri: t.uri,
      assignable: t.assignable,
      status: t.status,
    })),
  }));
}

/** A tag of a course in the admin API (enabled frameworks only). */
export const adminCourseCompetence = publicCompetence;
export type AdminCourseCompetence = z.infer<typeof adminCourseCompetence>;

const reportTerm = z.strictObject({
  code: z.string(),
  label: localizedLabel,
  /** Codes the file names as taking over; empty when it names none. */
  replaced_by: z.array(z.string()),
  /** Courses tagged with the term when the report was made. */
  courses: z.int().min(0),
});

/** Outcome of `import-competence-framework` (also stored as `last_import_report`). */
export const competenceImportReport = z.strictObject({
  key: z.string(),
  version: z.string(),
  /** Version loaded before; null on the first import. */
  previous_version: z.string().nullable(),
  created: z.int().min(0),
  updated: z.int().min(0),
  unchanged: z.int().min(0),
  /**
   * Terms this import made obsolete. A long list is cut when it is stored (terms
   * that courses use are always kept): see `obsoleted_total`.
   */
  obsoleted: z.array(reportTerm),
  /** Codes of obsolete terms that came back; cut likewise. */
  reactivated: z.array(z.string()),
  /** Present when `obsoleted` was cut: how many there were. */
  obsoleted_total: z.int().min(0).optional(),
  /** Present when `reactivated` was cut: how many there were. */
  reactivated_total: z.int().min(0).optional(),
});
export type CompetenceImportReport = z.infer<typeof competenceImportReport>;

const obsoleteInUse = z.strictObject({
  code: z.string(),
  label: localizedLabel,
  replaced_by: z.array(z.string()),
  /** Courses (any status, not deleted) still tagged with the term. */
  course_count: z.int().min(1),
  /** The first 20, by organization and code. */
  courses: z.array(
    z.strictObject({
      id: z.uuid(),
      ext_id: z.string(),
      organization_id: z.uuid(),
      organization_slug: z.string(),
      title: z.string().nullable(),
    }),
  ),
});

/** One row of the *Competence frameworks* admin page. */
export const adminCompetenceFramework = z.strictObject({
  key: z.string(),
  version: z.string(),
  title: localizedLabel,
  source_url: z.string(),
  licence: z.string(),
  attribution: competenceAttribution,
  enabled: z.boolean(),
  filterable: z.boolean(),
  show_as_tag: z.boolean(),
  sort_order: z.int(),
  imported_at: z.iso.datetime({ offset: true }),
  /** ESCO: the collections and languages loaded; null for a framework loaded whole. */
  scope: competenceFrameworkScope.nullable(),
  /** Active terms, and how many of them courses can be tagged with. */
  terms: z.strictObject({
    active: z.int().min(0),
    assignable: z.int().min(0),
    obsolete: z.int().min(0),
  }),
  /** Published courses tagged with a term of the framework, out of all published courses. */
  coverage: z.strictObject({
    tagged_courses: z.int().min(0),
    published_courses: z.int().min(0),
  }),
  /**
   * Version of the file this release ships for the framework
   * (`db/frameworks/<key>.json`); null when it ships none. Differs from
   * `version` when the operator has an import pending.
   */
  shipped_version: z.string().nullable(),
  last_import_report: competenceImportReport.nullable(),
  /** Obsolete terms courses still use, for the alliance to review. */
  obsolete_in_use: z.array(obsoleteInUse),
});
export type AdminCompetenceFramework = z.infer<typeof adminCompetenceFramework>;

/** `GET /api/admin/v1/competence-frameworks`: by `sort_order`, then key. */
export const adminCompetenceFrameworkList = z.strictObject({
  items: z.array(adminCompetenceFramework),
});
export type AdminCompetenceFrameworkList = z.infer<typeof adminCompetenceFrameworkList>;

/**
 * `PATCH /api/admin/v1/competence-frameworks/{key}`. Turning `filterable` or
 * `show_as_tag` on turns `enabled` on; turning `enabled` off turns both off.
 */
export const competenceFrameworkPatch = z
  .strictObject({
    enabled: z.boolean().optional(),
    filterable: z.boolean().optional(),
    show_as_tag: z.boolean().optional(),
    sort_order: z.int().min(-32768).max(32767).optional(),
  })
  .refine((p) => Object.values(p).some((v) => v !== undefined), {
    message: 'Give at least one member',
  })
  .refine((p) => !(p.enabled === false && (p.filterable === true || p.show_as_tag === true)), {
    message: 'A disabled framework is neither filterable nor shown as tag',
  });
export type CompetenceFrameworkPatch = z.infer<typeof competenceFrameworkPatch>;

/** Display order of frameworks: `sort_order`, then key. */
export function sortCompetenceFrameworks<T extends { key: string; sort_order: number }>(
  frameworks: readonly T[],
): T[] {
  return [...frameworks].sort((a, b) => a.sort_order - b.sort_order || a.key.localeCompare(b.key));
}
