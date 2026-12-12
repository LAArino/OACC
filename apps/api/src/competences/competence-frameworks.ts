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
  type CompetenceIndexFramework,
  type CompetenceTermKind,
  type CompetenceTermStatus,
  type LocalizedLabel,
  type PublicCompetenceFramework,
} from '@oecp/schemas';
import { sql } from 'kysely';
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

export interface LoadedCompetenceFramework {
  key: string;
  version: string;
  title: LocalizedLabel;
  source_url: string;
  licence: string;
  attribution: CompetenceAttribution;
  enabled: boolean;
  filterable: boolean;
  show_as_tag: boolean;
  sort_order: number;
  /** Every term, obsolete ones included, by `sort_order` then code. */
  terms: LoadedCompetenceTerm[];
}

/**
 * The loaded frameworks with their terms, by `sort_order` then key. Meant for
 * frameworks that are listed whole (GreenComp, DigComp…); a framework of
 * thousands of terms (ESCO, phase 2) needs a search instead.
 */
export async function loadCompetenceFrameworks(
  db: Db,
  options: { enabledOnly?: boolean } = {},
): Promise<LoadedCompetenceFramework[]> {
  let query = db
    .selectFrom('competence_frameworks')
    .select([
      'key',
      'version',
      'title',
      'source_url',
      'licence',
      'attribution',
      'enabled',
      'filterable',
      'show_as_tag',
      'sort_order',
    ])
    .orderBy('sort_order')
    .orderBy('key');
  if (options.enabledOnly) query = query.where('enabled', '=', true);
  const frameworks = await query.execute();
  if (frameworks.length === 0) return [];
  const keys = frameworks.map((f) => f.key);
  const terms = await db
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
      sql<string[]>`COALESCE((
        SELECT array_agg(p.code ORDER BY p.sort_order, p.code)
        FROM competence_term_broader b
        JOIN competence_terms p ON p.id = b.broader_id
        WHERE b.term_id = t.id), '{}'::text[])`.as('parents'),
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
  return frameworks.map((f) => ({ ...f, terms: byFramework.get(f.key) ?? [] }));
}

/** What `checkCompetenceReferences` takes: every loaded framework, enabled or not. */
export function toCompetenceIndex(
  frameworks: readonly LoadedCompetenceFramework[],
): CompetenceIndexFramework[] {
  return frameworks.map((f) => ({
    key: f.key,
    enabled: f.enabled,
    terms: f.terms.map((t) => ({
      code: t.code,
      uri: t.uri,
      assignable: t.assignable,
      status: t.status,
    })),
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
        term_count: active.length,
        terms:
          active.length > COMPETENCE_FRAMEWORK_LISTED_TERMS_MAX
            ? []
            : active.map((t) => ({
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
