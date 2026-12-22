// SPDX-License-Identifier: EUPL-1.2
/**
 * Course tags (ADR-0019) on the write side: checking `competences` against the
 * loaded frameworks and replacing a course's links of enabled frameworks.
 * Shared by {@link CanonicalWriter} and the admin course service.
 */
import {
  checkCompetenceReferences,
  competenceRef,
  ERROR_CODES,
  type ErrorSeverityCode,
  type ProblemError,
} from '@oecp/schemas';
import type { Transaction } from 'kysely';
import {
  type LoadedCompetenceIndex,
  loadCompetenceIndex,
} from '../competences/competence-frameworks.js';
import type { Database } from '../db/database.js';

type Trx = Transaction<Database>;

export type CompetenceCheck = { ok: true; value: string[] } | { ok: false; errors: ProblemError[] };

/** `<framework>:<code>` tags the course has in ENABLED frameworks (disabled ones are never read). */
export async function enabledCompetenceRefs(trx: Trx, courseId: string): Promise<string[]> {
  const rows = await trx
    .selectFrom('course_competences as cc')
    .innerJoin('competence_terms as t', 't.id', 'cc.term_id')
    .innerJoin('competence_frameworks as f', 'f.key', 't.framework_key')
    .select(['f.key as framework', 't.code'])
    .where('cc.course_id', '=', courseId)
    .where('f.enabled', '=', true)
    .execute();
  return rows.map((r) => competenceRef(r.framework, r.code));
}

/**
 * Strict check of new input. `existing`: the tags the course already has in
 * enabled frameworks (empty for a new course), so an obsolete term it has is
 * kept. Errors carry `${pointer}/<index>`. `frameworks`: the whole index, when the
 * caller checks many courses; otherwise only the terms of `input` are read.
 */
export async function checkCourseCompetences(
  trx: Trx,
  input: readonly string[],
  existing: readonly string[],
  pointer: string,
  frameworks?: readonly LoadedCompetenceIndex[],
): Promise<CompetenceCheck> {
  const loaded = frameworks ?? (await loadCompetenceIndex(trx, input));
  const result = checkCompetenceReferences(input, loaded, existing);
  if (result.ok) return result;
  return {
    ok: false,
    errors: result.errors.map((e) => ({
      code: e.code as ErrorSeverityCode,
      severity: 'error',
      message: `${ERROR_CODES[e.code as ErrorSeverityCode].message}: ${e.detail}`,
      pointer: `${pointer}/${e.index}`,
    })),
  };
}

/**
 * Makes the course's links of ENABLED frameworks equal to `refs`: links not in
 * the list go, missing ones are inserted (`manual`, by `actor`), the others stay
 * as they are. Links of disabled frameworks are neither read nor touched.
 * Lenient: a reference whose framework is not enabled or whose term no longer
 * exists is skipped (a stored override must never make a write fail).
 */
export async function replaceCompetenceLinks(
  trx: Trx,
  courseId: string,
  refs: readonly string[],
  actor: string | null,
  frameworks?: readonly LoadedCompetenceIndex[],
): Promise<void> {
  const loaded = frameworks ?? (await loadCompetenceIndex(trx, refs));
  const termIds = new Map<string, string>();
  for (const f of loaded) {
    if (!f.enabled) continue;
    for (const t of f.terms) termIds.set(competenceRef(f.key, t.code), t.id);
  }
  const wanted = new Set<string>();
  for (const ref of refs) {
    const id = termIds.get(ref);
    if (id !== undefined) wanted.add(id);
  }
  const current = await trx
    .selectFrom('course_competences as cc')
    .innerJoin('competence_terms as t', 't.id', 'cc.term_id')
    .innerJoin('competence_frameworks as f', 'f.key', 't.framework_key')
    .select('cc.term_id')
    .where('cc.course_id', '=', courseId)
    .where('f.enabled', '=', true)
    .execute();
  const have = new Set(current.map((r) => r.term_id));
  const remove = [...have].filter((id) => !wanted.has(id));
  if (remove.length > 0) {
    await trx
      .deleteFrom('course_competences')
      .where('course_id', '=', courseId)
      .where('term_id', 'in', remove)
      .execute();
  }
  const add = [...wanted].filter((id) => !have.has(id));
  if (add.length > 0) {
    await trx
      .insertInto('course_competences')
      .values(add.map((term_id) => ({ course_id: courseId, term_id, created_by: actor })))
      .onConflict((oc) => oc.columns(['course_id', 'term_id']).doNothing())
      .execute();
  }
}
