// SPDX-License-Identifier: EUPL-1.2
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  type AdminCompetenceFramework,
  type CompetenceFrameworkPatch,
  competenceFrameworkFile,
  competenceFrameworkKey,
  type LocalizedLabel,
} from '@oecp/schemas';
import { type Kysely, sql } from 'kysely';
import { ProblemException } from '../../common/problem.js';
import type { Database } from '../../db/database.js';
import { type Db, KYSELY } from '../../db/db.module.js';
import type { AdminPrincipal } from '../auth/claims.js';

/** Directory of the framework files the release ships (`db/frameworks`); overridable in tests. */
export const COMPETENCE_FRAMEWORKS_DIR = Symbol('COMPETENCE_FRAMEWORKS_DIR');

/** Resolved from the module, so it works from `src` and from `dist`. */
const DEFAULT_DIR = fileURLToPath(new URL('../../../db/frameworks/', import.meta.url));

/** Courses listed per obsolete term. */
const OBSOLETE_COURSES_LISTED = 20;

/** The same visible-course predicate as the catalogue, on `c` and `org`. */
const PUBLISHED = sql`c.status = 'published' AND c.deleted_at IS NULL AND org.deleted_at IS NULL`;

type Reader = Kysely<Database>;
type ObsoleteInUse = AdminCompetenceFramework['obsolete_in_use'];

@Injectable()
export class CompetenceFrameworksAdminService {
  private readonly dir: string;

  constructor(
    @Inject(KYSELY) private readonly db: Db,
    @Optional() @Inject(COMPETENCE_FRAMEWORKS_DIR) dir?: string,
  ) {
    this.dir = dir ?? DEFAULT_DIR;
  }

  /** Every loaded framework, enabled or not, by `sort_order` then key. */
  list(): Promise<AdminCompetenceFramework[]> {
    return this.load(this.db);
  }

  async update(
    admin: AdminPrincipal,
    key: string,
    patch: CompetenceFrameworkPatch,
  ): Promise<AdminCompetenceFramework> {
    if (!competenceFrameworkKey.safeParse(key).success) throw notFound();
    await this.db.transaction().execute(async (trx) => {
      const current = await trx
        .selectFrom('competence_frameworks')
        .select(['enabled', 'filterable', 'show_as_tag', 'sort_order'])
        .where('key', '=', key)
        .forUpdate()
        .executeTakeFirst();
      if (!current) throw notFound();
      let { enabled, filterable, show_as_tag: showAsTag } = current;
      enabled = patch.enabled ?? enabled;
      filterable = patch.filterable ?? filterable;
      showAsTag = patch.show_as_tag ?? showAsTag;
      if (patch.enabled === false) {
        filterable = false;
        showAsTag = false;
      } else if (filterable || showAsTag) {
        enabled = true;
      }
      const after = {
        enabled,
        filterable,
        show_as_tag: showAsTag,
        sort_order: patch.sort_order ?? current.sort_order,
      };
      const changes: Record<string, { from: unknown; to: unknown }> = {};
      for (const field of ['enabled', 'filterable', 'show_as_tag', 'sort_order'] as const) {
        if (after[field] !== current[field]) {
          changes[field] = { from: current[field], to: after[field] };
        }
      }
      if (Object.keys(changes).length === 0) return;
      await trx
        .updateTable('competence_frameworks')
        .set({ ...after, updated_at: new Date() })
        .where('key', '=', key)
        .execute();
      await trx
        .insertInto('audit_log')
        .values({
          actor_sub: admin.sub,
          actor_org_id: admin.orgId ?? null,
          action: 'competence_framework.update',
          entity_type: 'competence_framework',
          entity_id: null,
          changes: { key, ...changes },
        })
        .execute();
    });
    const [item] = await this.load(this.db, key);
    if (!item) throw notFound();
    return item;
  }

  private async load(db: Reader, only?: string): Promise<AdminCompetenceFramework[]> {
    let query = db
      .selectFrom('competence_frameworks')
      .selectAll()
      .orderBy('sort_order')
      .orderBy('key');
    if (only !== undefined) query = query.where('key', '=', only);
    const frameworks = await query.execute();
    if (frameworks.length === 0) return [];
    const [termCounts, tagged, published, obsolete] = await Promise.all([
      this.termCounts(db),
      this.taggedCourses(db),
      this.publishedCourses(db),
      this.obsoleteInUse(db),
    ]);
    return Promise.all(
      frameworks.map(async (f): Promise<AdminCompetenceFramework> => ({
        key: f.key,
        version: f.version,
        title: f.title,
        source_url: f.source_url,
        licence: f.licence,
        attribution: f.attribution,
        enabled: f.enabled,
        filterable: f.filterable,
        show_as_tag: f.show_as_tag,
        sort_order: f.sort_order,
        imported_at: new Date(f.imported_at).toISOString(),
        scope: f.scope,
        terms: termCounts.get(f.key) ?? { active: 0, assignable: 0, obsolete: 0 },
        coverage: { tagged_courses: tagged.get(f.key) ?? 0, published_courses: published },
        shipped_version: await this.shippedVersion(f.key),
        last_import_report: f.last_import_report,
        obsolete_in_use: obsolete.get(f.key) ?? [],
      })),
    );
  }

  private async termCounts(db: Reader) {
    const rows = await db
      .selectFrom('competence_terms')
      .select([
        'framework_key',
        sql<number>`count(*) FILTER (WHERE status = 'active')::int`.as('active'),
        sql<number>`count(*) FILTER (WHERE status = 'active' AND assignable)::int`.as('assignable'),
        sql<number>`count(*) FILTER (WHERE status = 'obsolete')::int`.as('obsolete'),
      ])
      .groupBy('framework_key')
      .execute();
    return new Map(
      rows.map((r) => [
        r.framework_key,
        { active: r.active, assignable: r.assignable, obsolete: r.obsolete },
      ]),
    );
  }

  /** Published courses with at least one tag in each framework (obsolete terms count). */
  private async taggedCourses(db: Reader): Promise<Map<string, number>> {
    const { rows } = await sql<{ framework_key: string; n: number }>`
      SELECT t.framework_key, count(DISTINCT c.id)::int AS n
      FROM course_competences cc
      JOIN competence_terms t ON t.id = cc.term_id
      JOIN courses c ON c.id = cc.course_id
      JOIN organizations org ON org.id = c.organization_id
      WHERE ${PUBLISHED}
      GROUP BY t.framework_key`.execute(db);
    return new Map(rows.map((r) => [r.framework_key, r.n]));
  }

  private async publishedCourses(db: Reader): Promise<number> {
    const { rows } = await sql<{ n: number }>`
      SELECT count(*)::int AS n
      FROM courses c JOIN organizations org ON org.id = c.organization_id
      WHERE ${PUBLISHED}`.execute(db);
    return rows[0]?.n ?? 0;
  }

  /** Obsolete terms that courses (any status, not deleted) are still tagged with. */
  private async obsoleteInUse(db: Reader): Promise<Map<string, ObsoleteInUse>> {
    const { rows } = await sql<{
      framework_key: string;
      code: string;
      label: LocalizedLabel;
      replaced_by: string[];
      course_count: number;
      id: string;
      ext_id: string;
      organization_id: string;
      organization_slug: string;
      title: string | null;
    }>`
      SELECT * FROM (
        SELECT t.framework_key, t.code, t.label, t.replaced_by, t.sort_order AS term_order,
          count(*) OVER (PARTITION BY t.id)::int AS course_count,
          row_number() OVER (PARTITION BY t.id ORDER BY org.slug, c.ext_id, c.id) AS rn,
          c.id, c.ext_id, c.organization_id, org.slug AS organization_slug,
          (SELECT x.title FROM course_texts x WHERE x.course_id = c.id AND x.lang = 'en') AS title
        FROM competence_terms t
        JOIN course_competences cc ON cc.term_id = t.id
        JOIN courses c ON c.id = cc.course_id AND c.deleted_at IS NULL
        JOIN organizations org ON org.id = c.organization_id
        WHERE t.status = 'obsolete'
      ) q
      WHERE q.rn <= ${OBSOLETE_COURSES_LISTED}
      ORDER BY q.framework_key, q.term_order, q.code, q.rn`.execute(db);
    const out = new Map<string, ObsoleteInUse>();
    for (const r of rows) {
      const list = out.get(r.framework_key) ?? [];
      let term = list.find((t) => t.code === r.code);
      if (!term) {
        term = {
          code: r.code,
          label: r.label,
          replaced_by: r.replaced_by,
          course_count: r.course_count,
          courses: [],
        };
        list.push(term);
      }
      term.courses.push({
        id: r.id,
        ext_id: r.ext_id,
        organization_id: r.organization_id,
        organization_slug: r.organization_slug,
        title: r.title,
      });
      out.set(r.framework_key, list);
    }
    return out;
  }

  /** Version of `<dir>/<key>.json`; null when it is missing, invalid or of another framework. */
  private async shippedVersion(key: string): Promise<string | null> {
    let raw: string;
    try {
      raw = await readFile(`${this.dir.replace(/\/+$/, '')}/${key}.json`, 'utf8');
    } catch {
      return null;
    }
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return null;
    }
    const parsed = competenceFrameworkFile.safeParse(json);
    return parsed.success && parsed.data.framework.key === key
      ? parsed.data.framework.version
      : null;
  }
}

function notFound(): ProblemException {
  return new ProblemException(404, 'oecp.request.not_found', 'Competence framework not found');
}
