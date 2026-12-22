// SPDX-License-Identifier: EUPL-1.2
/**
 * Read side of competence frameworks (ADR-0019), shared by the writer, the
 * admin API, the public catalogue and the OEAPI read API. One alliance per
 * deployment: the tables hold exactly its frameworks.
 */
import {
  type AdminCompetenceFrameworkReference,
  COMPETENCE_FRAMEWORK_LISTED_TERMS_MAX,
  type CompetenceAttribution,
  type CompetenceFrameworkScope,
  type CompetenceIndexFramework,
  type CompetenceIndexTerm,
  competenceRef,
  type CompetenceTermKind,
  type CompetenceTermStatus,
  type LocalizedLabel,
  parseCompetenceRef,
  type PublicCompetenceFramework,
} from '@oecp/schemas';
import { type RawBuilder, sql } from 'kysely';
import type { Db } from '../db/db.module.js';

export interface LoadedCompetenceTerm {
  id: string;
  code: string;
  uri: string | null;
  kind: CompetenceTermKind;
  assignable: boolean;
  label: LocalizedLabel;
  description: LocalizedLabel | null;
  status: CompetenceTermStatus;
  /** Codes of the broader terms, in the order of the framework's terms. */
  parents: string[];
  replaced_by: string[];
  sort_order: number;
  ancestor_ids: string[];
}

/** Codes of the broader terms of `t`, in term order. */
const PARENT_CODES = sql<string[]>`COALESCE((
  SELECT array_agg(p.code ORDER BY p.sort_order, p.code)
  FROM competence_term_broader b
  JOIN competence_terms p ON p.id = b.broader_id
  WHERE b.term_id = t.id), '{}'::text[])`;

/** A loaded framework without its terms. */
export interface CompetenceFrameworkHeader {
  key: string;
  version: string;
  title: LocalizedLabel;
  source_url: string;
  licence: string;
  attribution: CompetenceAttribution;
  /** ESCO: what is loaded of it. */
  scope: CompetenceFrameworkScope | null;
  enabled: boolean;
  filterable: boolean;
  show_as_tag: boolean;
  sort_order: number;
  /**
   * The terms are found by search instead of listed whole: ESCO (whatever part of it
   * is loaded) and any framework of more than 200 active terms.
   */
  searched: boolean;
}

export interface LoadedCompetenceFramework extends CompetenceFrameworkHeader {
  /** Number of active terms, also when they are not listed. */
  term_count: number;
  /**
   * Every term, obsolete ones included, by `sort_order` then code; empty for a
   * framework that is `searched`.
   */
  terms: LoadedCompetenceTerm[];
}

/** The loaded frameworks, by `sort_order` then key. */
export async function loadFrameworkHeaders(
  db: Db,
  options: { enabledOnly?: boolean } = {},
): Promise<CompetenceFrameworkHeader[]> {
  let query = db
    .selectFrom('competence_frameworks as f')
    .select([
      'f.key',
      'f.version',
      'f.title',
      'f.source_url',
      'f.licence',
      'f.attribution',
      'f.scope',
      'f.enabled',
      'f.filterable',
      'f.show_as_tag',
      'f.sort_order',
      // Stops counting past the limit: this runs on every catalogue search.
      sql<boolean>`(f.scope IS NOT NULL OR (SELECT count(*) FROM (
          SELECT 1 FROM competence_terms t WHERE t.framework_key = f.key AND t.status = 'active'
          LIMIT ${COMPETENCE_FRAMEWORK_LISTED_TERMS_MAX + 1}) x)
        > ${COMPETENCE_FRAMEWORK_LISTED_TERMS_MAX})`.as('searched'),
    ])
    .orderBy('f.sort_order')
    .orderBy('f.key');
  if (options.enabledOnly) query = query.where('f.enabled', '=', true);
  return query.execute();
}

/**
 * The loaded frameworks with the terms of those that are listed whole (GreenComp,
 * DigComp…), for reference data. The terms of a `searched` framework (ESCO) are
 * never read here: see {@link searchCompetenceTerms} and {@link loadCompetenceIndex}.
 */
export async function loadCompetenceFrameworks(
  db: Db,
  options: { enabledOnly?: boolean } = {},
): Promise<LoadedCompetenceFramework[]> {
  const frameworks = await loadFrameworkHeaders(db, options);
  if (frameworks.length === 0) return [];
  const counts = await db
    .selectFrom('competence_terms')
    .select(['framework_key', sql<number>`count(*)::int`.as('n')])
    .where('status', '=', 'active')
    .groupBy('framework_key')
    .execute();
  const termCount = new Map(counts.map((c) => [c.framework_key, c.n]));
  const keys = frameworks.filter((f) => !f.searched).map((f) => f.key);
  const terms =
    keys.length === 0
      ? []
      : await db
          .selectFrom('competence_terms as t')
          .select([
            't.id',
            't.framework_key',
            't.code',
            't.uri',
            't.kind',
            't.assignable',
            't.label',
            't.description',
            't.status',
            't.replaced_by',
            't.sort_order',
            't.ancestor_ids',
            PARENT_CODES.as('parents'),
          ])
          .where('t.framework_key', 'in', keys)
          .orderBy('t.sort_order')
          .orderBy('t.code')
          .execute();
  const byFramework = new Map<string, LoadedCompetenceTerm[]>();
  for (const t of terms) {
    const list = byFramework.get(t.framework_key) ?? [];
    list.push({
      id: t.id,
      code: t.code,
      uri: t.uri,
      kind: t.kind,
      assignable: t.assignable,
      label: t.label,
      description: t.description,
      status: t.status,
      parents: t.parents,
      replaced_by: t.replaced_by,
      sort_order: t.sort_order,
      ancestor_ids: t.ancestor_ids,
    });
    byFramework.set(t.framework_key, list);
  }
  return frameworks.map((f) => ({
    ...f,
    term_count: termCount.get(f.key) ?? 0,
    terms: byFramework.get(f.key) ?? [],
  }));
}

/** A framework with what checking and storing references needs of its terms. */
export interface LoadedCompetenceIndex extends CompetenceIndexFramework {
  terms: (CompetenceIndexTerm & { id: string })[];
}

/**
 * What `checkCompetenceReferences` takes: every loaded framework, enabled or not,
 * with its terms (ESCO's too), without names. With `refs` (references or URIs) only
 * the terms they name are read: that is enough to check and to store those.
 */
export async function loadCompetenceIndex(
  db: Db,
  refs?: readonly string[],
): Promise<LoadedCompetenceIndex[]> {
  const frameworks = await db
    .selectFrom('competence_frameworks')
    .select(['key', 'enabled'])
    .orderBy('sort_order')
    .orderBy('key')
    .execute();
  if (frameworks.length === 0) return [];
  let query = db
    .selectFrom('competence_terms')
    .select(['id', 'framework_key', 'code', 'uri', 'assignable', 'status'])
    .orderBy('sort_order')
    .orderBy('code');
  if (refs) {
    const texts = [...new Set(refs.map((r) => r.trim()))];
    const parsed = texts.map(parseCompetenceRef).filter((r) => r !== null);
    query = query.where(
      sql<boolean>`((framework_key, code) IN (SELECT * FROM unnest(
          ${parsed.map((r) => r.framework)}::text[], ${parsed.map((r) => r.code)}::text[]))
        OR uri = ANY(${texts}::text[]))`,
    );
  }
  const byFramework = new Map<string, LoadedCompetenceIndex['terms']>();
  for (const { framework_key, ...term } of await query.execute()) {
    const list = byFramework.get(framework_key);
    if (list) list.push(term);
    else byFramework.set(framework_key, [term]);
  }
  return frameworks.map((f) => ({ ...f, terms: byFramework.get(f.key) ?? [] }));
}

export interface CompetenceTermRow {
  framework: string;
  code: string;
  kind: CompetenceTermKind;
  assignable: boolean;
  parents: string[];
  uri: string | null;
  label: LocalizedLabel;
  description: LocalizedLabel | null;
  status: CompetenceTermStatus;
}

const TERM_COLUMNS = sql`t.framework_key AS framework, t.code, t.kind, t.assignable,
  ${PARENT_CODES} AS parents, t.uri, t.label, t.description, t.status`;

/** Trigram similarity from which a mistyped word finds a term (only when nothing matches it). */
const TERM_WORD_SIMILARITY = 0.6;

/**
 * Active terms of enabled frameworks whose names (label or other names, in any loaded
 * language) contain every word of `q`; when there is none, those most similar to it.
 * Best first: the name in `lang` or in English is `q`, starts with it, has a word that
 * starts with it, contains it; then the terms found by another name.
 */
export async function searchCompetenceTerms(
  db: Db,
  options: {
    q: string;
    framework?: string | undefined;
    assignable: boolean;
    limit: number;
    lang: string;
  },
): Promise<CompetenceTermRow[]> {
  const { q, lang } = options;
  const words = q.split(/\s+/).filter(Boolean);
  const like = (text: string) => sql`oecp_search_fold(${text.replace(/[\\%_]/g, '\\$&')})`;
  const fq = sql`oecp_search_fold(${q})`;
  const name = (l: string) => sql`oecp_search_fold(coalesce(t.label ->> ${l}, ''))`;
  const rank = (l: string) => sql`CASE
      WHEN ${name(l)} = ${fq} THEN 4
      WHEN ${name(l)} LIKE ${like(q)} || '%' THEN 3
      WHEN (' ' || ${name(l)}) LIKE '% ' || ${like(q)} || '%' THEN 2
      WHEN ${name(l)} LIKE '%' || ${like(q)} || '%' THEN 1
      ELSE 0 END`;
  const scope = sql`t.status = 'active'
      AND t.framework_key IN (SELECT key FROM competence_frameworks WHERE enabled)
      ${options.framework === undefined ? sql`` : sql`AND t.framework_key = ${options.framework}`}
      ${options.assignable ? sql`AND t.assignable` : sql``}`;
  const select = (match: RawBuilder<unknown>) => sql<CompetenceTermRow>`
    SELECT ${TERM_COLUMNS} FROM competence_terms t
    WHERE ${scope} AND ${match}
    ORDER BY greatest(${rank(lang)}, ${rank('en')}) DESC,
      greatest(word_similarity(${fq}, ${name(lang)}), word_similarity(${fq}, ${name('en')})) DESC,
      length(t.label ->> 'en'), t.sort_order, t.framework_key, t.code
    LIMIT ${options.limit}`;
  const exact = await select(
    sql.join(
      words.map((w) => sql`t.search_text LIKE '%' || ${like(w)} || '%'`),
      sql` AND `,
    ),
  ).execute(db);
  if (exact.rows.length > 0 || q.length < 4) return exact.rows;
  // `<%` uses the session threshold; set it for this transaction only.
  const similar = await db.transaction().execute(async (trx) => {
    await sql`SELECT set_config('pg_trgm.word_similarity_threshold',
      ${String(TERM_WORD_SIMILARITY)}, true)`.execute(trx);
    return select(sql`${fq} <% t.search_text`).execute(trx);
  });
  return similar.rows;
}

/** The terms of enabled frameworks that `refs` name, obsolete ones too, in the order given. */
export async function resolveCompetenceTerms(
  db: Db,
  refs: readonly string[],
): Promise<CompetenceTermRow[]> {
  const parsed = refs.map(parseCompetenceRef).filter((r) => r !== null);
  if (parsed.length === 0) return [];
  const { rows } = await sql<CompetenceTermRow>`
    SELECT ${TERM_COLUMNS}
    FROM (SELECT DISTINCT ON (framework, code) framework, code, pos
          FROM unnest(${parsed.map((r) => r.framework)}::text[], ${parsed.map((r) => r.code)}::text[])
            WITH ORDINALITY AS r(framework, code, pos)
          ORDER BY framework, code, pos) r
    JOIN competence_terms t ON t.framework_key = r.framework AND t.code = r.code
    JOIN competence_frameworks f ON f.key = t.framework_key AND f.enabled
    ORDER BY r.pos`.execute(db);
  return rows;
}

/** An enabled framework as the catalogue search uses it. */
export interface CompetenceSearchFramework {
  key: string;
  enabled: boolean;
  filterable: boolean;
  searched?: boolean;
  /** The terms its `competence` filters name (or more). */
  terms: readonly { id: string; code: string; status: CompetenceTermStatus }[];
}

/** The enabled frameworks and, of their terms, those that `filters` name. */
export async function loadSearchFrameworks(
  db: Db,
  filters: Readonly<Record<string, readonly string[]>>,
): Promise<CompetenceSearchFramework[]> {
  const headers = await loadFrameworkHeaders(db, { enabledOnly: true });
  const refs = headers.flatMap((f) =>
    Object.hasOwn(filters, f.key)
      ? (filters[f.key] ?? []).map((code) => competenceRef(f.key, code))
      : [],
  );
  const named = refs.length === 0 ? [] : await loadCompetenceIndex(db, refs);
  const terms = new Map(named.map((f) => [f.key, f.terms]));
  return headers.map((f) => ({
    key: f.key,
    enabled: f.enabled,
    filterable: f.filterable,
    searched: f.searched,
    terms: terms.get(f.key) ?? [],
  }));
}

/** Frameworks of the admin reference (course form and CSV console). */
export function toAdminCompetenceReference(
  frameworks: readonly LoadedCompetenceFramework[],
): AdminCompetenceFrameworkReference[] {
  return frameworks.map((f) => ({
    key: f.key,
    version: f.version,
    title: f.title,
    enabled: f.enabled,
    sort_order: f.sort_order,
    searched: f.searched,
    terms: f.terms.map((t) => ({
      code: t.code,
      kind: t.kind,
      assignable: t.assignable,
      parents: t.parents,
      uri: t.uri,
      label: t.label,
      description: t.description,
      status: t.status,
    })),
  }));
}

/** Enabled frameworks of `GET /api/public/v1/reference`: active terms only. */
export function toPublicCompetenceFrameworks(
  frameworks: readonly LoadedCompetenceFramework[],
): PublicCompetenceFramework[] {
  return frameworks
    .filter((f) => f.enabled)
    .map((f) => {
      const active = f.terms.filter((t) => t.status === 'active');
      const codes = new Set(active.map((t) => t.code));
      return {
        key: f.key,
        version: f.version,
        title: f.title,
        source_url: f.source_url,
        licence: f.licence,
        attribution: f.attribution,
        filterable: f.filterable,
        show_as_tag: f.show_as_tag,
        sort_order: f.sort_order,
        term_count: f.term_count,
        terms: active.map((t) => ({
          code: t.code,
          kind: t.kind,
          assignable: t.assignable,
          parents: t.parents.filter((p) => codes.has(p)),
          uri: t.uri,
          label: t.label,
          description: t.description,
        })),
      };
    });
}

/** A tag of a course, with what the readers need to pick and order tags. */
export interface CourseCompetenceRow {
  course_id: string;
  framework: string;
  framework_version: string;
  show_as_tag: boolean;
  code: string;
  uri: string | null;
  label: LocalizedLabel;
  status: CompetenceTermStatus;
}

/**
 * Tags of the given courses in **enabled** frameworks (tags of a disabled
 * framework are neither shown nor touched), obsolete terms included, ordered by
 * framework (`sort_order`, key) and term (`sort_order`, code).
 */
export async function loadCourseCompetences(
  db: Db,
  courseIds: readonly string[],
  options: { tagsOnly?: boolean } = {},
): Promise<Map<string, CourseCompetenceRow[]>> {
  const out = new Map<string, CourseCompetenceRow[]>();
  if (courseIds.length === 0) return out;
  let query = db
    .selectFrom('course_competences as cc')
    .innerJoin('competence_terms as t', 't.id', 'cc.term_id')
    .innerJoin('competence_frameworks as f', 'f.key', 't.framework_key')
    .select([
      'cc.course_id',
      'f.key as framework',
      'f.version as framework_version',
      'f.show_as_tag',
      't.code',
      't.uri',
      't.label',
      't.status',
    ])
    .where(sql<boolean>`cc.course_id = ANY(${[...courseIds]}::uuid[])`)
    .where('f.enabled', '=', true)
    .orderBy('f.sort_order')
    .orderBy('f.key')
    .orderBy('t.sort_order')
    .orderBy('t.code');
  if (options.tagsOnly) query = query.where('f.show_as_tag', '=', true);
  for (const row of await query.execute()) {
    const list = out.get(row.course_id) ?? [];
    list.push(row);
    out.set(row.course_id, list);
  }
  return out;
}
