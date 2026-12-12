// SPDX-License-Identifier: EUPL-1.2
import { readFile } from 'node:fs/promises';
import { Inject, Injectable } from '@nestjs/common';
import {
  type CompetenceFrameworkFile,
  type CompetenceImportReport,
  type LocalizedLabel,
  competenceFrameworkFile,
  issuesToProblemErrors,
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
import { type Db, KYSELY } from '../db/db.module.js';
import {
  type CliOutput,
  EXIT,
  type ExitCode,
  type ImportCompetenceFrameworkOptions,
} from './program.js';

/** `audit_log.actor_sub` of imports made by this command. */
export const COMPETENCE_IMPORT_ACTOR = 'system:cli';
/** Distance between the `sort_order` of two frameworks on first import. */
const SORT_ORDER_STEP = 10;
const BATCH = 500;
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
 * `oecp import-competence-framework` (ADR-0019): loads a framework file or a new
 * version of it in one transaction. Terms are never deleted: those the file no
 * longer has (or retires with `replaced_by`) become obsolete, because courses may
 * be tagged with them. The rules live in {@link planFrameworkImport}; this class
 * reads the state, applies the plan and prints the report.
 */
@Injectable()
export class ImportCompetenceFrameworkCommand {
  constructor(@Inject(KYSELY) private readonly db: Db) {}

  async run(options: ImportCompetenceFrameworkOptions, output: CliOutput): Promise<ExitCode> {
    let raw: unknown;
    try {
      raw = JSON.parse(await readFile(options.file, 'utf8'));
    } catch (error) {
      output.writeErr(`Cannot read framework file ${options.file}: ${(error as Error).message}\n`);
      return EXIT.FAILURE;
    }
    const parsed = competenceFrameworkFile.safeParse(raw);
    if (!parsed.success) {
      output.writeErr(`Invalid framework file ${options.file}:\n`);
      for (const e of issuesToProblemErrors(parsed.error.issues)) {
        output.writeErr(`  ${e.pointer ?? '/'}: ${e.message}\n`);
      }
      return EXIT.FAILURE;
    }
    const file = parsed.data;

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
      .select('version')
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
      current: { version: framework?.version ?? null, terms, foreignUris },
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
      last_import_report: plan.report,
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
    for (const t of plan.terms) {
      if (t.action === 'create' || t.action === 'unchanged' || t.action === 'keep') continue;
      const id = ids.get(t.code) as string;
      const f = t.file;
      await trx
        .updateTable('competence_terms')
        .set({
          status: t.status,
          obsolete_since_version: t.obsolete_since_version,
          ...(f
            ? {
                label: f.label as LocalizedLabel,
                description: f.description as LocalizedLabel | null,
                kind: f.kind,
                assignable: f.assignable,
                uri: f.uri,
                sort_order: f.sort_order,
                replaced_by: t.replaced_by,
              }
            : {}),
        })
        .where('id', '=', id)
        .execute();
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
    for (const [code, ancestors] of plan.ancestors) {
      const want = ancestors.map((a) => ids.get(a) as string).sort();
      const have = [...(storedAncestors.get(code) ?? [])].sort();
      if (want.length === have.length && want.every((v, i) => v === have[i])) continue;
      await trx
        .updateTable('competence_terms')
        .set({ ancestor_ids: want })
        .where('id', '=', ids.get(code) as string)
        .execute();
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
    for (const o of r.obsoleted) {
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
    for (const code of r.reactivated) output.writeOut(`reactivated  ${code}\n`);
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
