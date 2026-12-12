// SPDX-License-Identifier: EUPL-1.2
/**
 * A small competence framework for tests (ADR-0019), inserted by SQL so that
 * suites do not depend on the import command: two areas, four competences and
 * one obsolete competence.
 *
 *   testcomp (version 1.0)
 *     1    Area one            (area, not assignable)
 *     1.1  Competence one-one
 *     1.2  Competence one-two
 *     2    Area two            (area, not assignable)
 *     2.1  Competence two-one  (has a URI)
 *     2.2  Competence two-two
 *     2.9  Retired competence  (obsolete, replaced by 2.2)
 */
import type { Kysely } from 'kysely';
import type { Database } from '../../src/db/database.js';

export const TEST_FRAMEWORK_KEY = 'testcomp';
export const TEST_TERM_URI = 'https://example.org/testcomp/2.1';

export interface SeedFrameworkOptions {
  key?: string;
  version?: string;
  enabled?: boolean;
  filterable?: boolean;
  show_as_tag?: boolean;
  sort_order?: number;
}

interface TermSeed {
  code: string;
  parent: string | null;
  kind: 'area' | 'competence';
  label: string;
  uri?: string;
  obsolete?: boolean;
  replaced_by?: string[];
}

const TERMS: TermSeed[] = [
  { code: '1', parent: null, kind: 'area', label: 'Area one' },
  { code: '1.1', parent: '1', kind: 'competence', label: 'Competence one-one' },
  { code: '1.2', parent: '1', kind: 'competence', label: 'Competence one-two' },
  { code: '2', parent: null, kind: 'area', label: 'Area two' },
  { code: '2.1', parent: '2', kind: 'competence', label: 'Competence two-one', uri: TEST_TERM_URI },
  { code: '2.2', parent: '2', kind: 'competence', label: 'Competence two-two' },
  {
    code: '2.9',
    parent: '2',
    kind: 'competence',
    label: 'Retired competence',
    obsolete: true,
    replaced_by: ['2.2'],
  },
];

/**
 * Inserts the test framework (enabled, filterable and shown as tag unless told
 * otherwise) and returns the id of each term by code. With another `key` the
 * URI is left out (URIs are unique across frameworks).
 */
export async function seedCompetenceFramework(
  db: Kysely<Database>,
  options: SeedFrameworkOptions = {},
): Promise<Record<string, string>> {
  const key = options.key ?? TEST_FRAMEWORK_KEY;
  const version = options.version ?? '1.0';
  const enabled = options.enabled ?? true;
  await db
    .insertInto('competence_frameworks')
    .values({
      key,
      version,
      title: { en: `Test framework ${key}` },
      source_url: 'https://example.org/testcomp',
      licence: 'CC-BY-4.0',
      attribution: {
        text: { en: `Test framework ${key}, © Example, 2026` },
        licence_url: 'https://creativecommons.org/licenses/by/4.0/',
        changes: null,
      },
      enabled,
      filterable: enabled && (options.filterable ?? true),
      show_as_tag: enabled && (options.show_as_tag ?? true),
      sort_order: options.sort_order ?? 0,
    })
    .execute();
  const ids: Record<string, string> = {};
  for (const [i, t] of TERMS.entries()) {
    const parentId = t.parent ? (ids[t.parent] as string) : null;
    const row = await db
      .insertInto('competence_terms')
      .values({
        framework_key: key,
        code: t.code,
        uri: key === TEST_FRAMEWORK_KEY ? (t.uri ?? null) : null,
        kind: t.kind,
        assignable: t.kind !== 'area',
        label: { en: t.label },
        description: { en: `Description of ${t.label.toLowerCase()}.` },
        status: t.obsolete ? 'obsolete' : 'active',
        since_version: version,
        obsolete_since_version: t.obsolete ? version : null,
        replaced_by: t.replaced_by ?? [],
        sort_order: i,
        ancestor_ids: parentId ? [parentId] : [],
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    ids[t.code] = row.id;
    if (parentId) {
      await db
        .insertInto('competence_term_broader')
        .values({ term_id: row.id, broader_id: parentId })
        .execute();
    }
  }
  return ids;
}

/** Tags a course with terms of a framework (`codes` as in the fixture above). */
export async function tagCourse(
  db: Kysely<Database>,
  courseId: string,
  codes: readonly string[],
  key: string = TEST_FRAMEWORK_KEY,
): Promise<void> {
  if (codes.length === 0) return;
  const terms = await db
    .selectFrom('competence_terms')
    .select(['id', 'code'])
    .where('framework_key', '=', key)
    .where('code', 'in', [...codes])
    .execute();
  if (terms.length !== new Set(codes).size) {
    throw new Error(`Unknown test term among ${codes.join(', ')}`);
  }
  await db
    .insertInto('course_competences')
    .values(terms.map((t) => ({ course_id: courseId, term_id: t.id, created_by: 'test' })))
    .execute();
}

/** The course's tags as stored, `<framework>:<code>`, every framework, sorted. */
export async function storedCompetences(db: Kysely<Database>, courseId: string): Promise<string[]> {
  const rows = await db
    .selectFrom('course_competences as cc')
    .innerJoin('competence_terms as t', 't.id', 'cc.term_id')
    .select(['t.framework_key', 't.code'])
    .where('cc.course_id', '=', courseId)
    .execute();
  return rows.map((r) => `${r.framework_key}:${r.code}`).sort();
}
