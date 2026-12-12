// SPDX-License-Identifier: EUPL-1.2
import 'reflect-metadata';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { adminCompetenceFramework, adminCompetenceFrameworkList } from '@oecp/schemas';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AdminJwtGuard } from '../../src/admin/auth/admin-jwt.guard.js';
import { AdminTokenVerifier } from '../../src/admin/auth/admin-token-verifier.js';
import {
  KyselyOrganizationDirectory,
  ORGANIZATION_DIRECTORY,
} from '../../src/admin/auth/organization-directory.js';
import { CompetenceFrameworksController } from '../../src/admin/competence-frameworks/competence-frameworks.controller.js';
import {
  COMPETENCE_FRAMEWORKS_DIR,
  CompetenceFrameworksAdminService,
} from '../../src/admin/competence-frameworks/competence-frameworks.service.js';
import { ProblemDetailsFilter } from '../../src/common/problem-details.filter.js';
import { KYSELY } from '../../src/db/db.module.js';
import { BASE_CLAIMS, createTestTokens } from '../support/admin-tokens.js';
import { seedCompetenceFramework, tagCourse } from '../support/competence-fixture.js';
import {
  createTestDatabase,
  describeWithDatabase,
  ORG,
  type TestDatabase,
} from '../support/test-database.js';

const ALLIANCE_SUB = '22222222-2222-4222-8222-222222222222';
const UIBK_SUB = '44444444-4444-4444-8444-444444444444';
const api = '/api/admin/v1/competence-frameworks';
const id = (n: number) => `c0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const COURSE = {
  published: id(1),
  draft: id(2),
  deletedCourse: id(3),
  deletedOrg: id(4),
  second: id(5),
};

const frameworkFile = (key: string, version: string) => ({
  framework: {
    key,
    version,
    title: { en: 'File framework' },
    source_url: 'https://example.org/framework',
    licence: 'CC-BY-4.0',
    attribution: {
      text: { en: 'File framework, Example, 2026' },
      licence_url: 'https://creativecommons.org/licenses/by/4.0/',
      changes: null,
    },
  },
  terms: [{ code: '1', kind: 'competence', label: { en: 'One' } }],
});

describe.runIf(describeWithDatabase === 'run')('Competence frameworks admin API', () => {
  let tdb: TestDatabase;
  let app: INestApplication;
  let dir: string;
  const auth = { alliance: '', partner: '' };
  const http = () => request(app.getHttpServer());
  const code = (res: request.Response) =>
    (res.body as { errors?: { code: string }[] }).errors?.[0]?.code;
  const audit = () =>
    tdb.db
      .selectFrom('audit_log')
      .selectAll()
      .where('action', '=', 'competence_framework.update')
      .orderBy('id')
      .execute();
  const list = async () =>
    adminCompetenceFrameworkList.parse(
      (await http().get(api).set('Authorization', auth.alliance).expect(200)).body,
    ).items;
  const patch = (key: string, body: object) =>
    http().patch(`${api}/${key}`).set('Authorization', auth.alliance).send(body);
  const row = (key: string) =>
    tdb.db
      .selectFrom('competence_frameworks')
      .select(['enabled', 'filterable', 'show_as_tag', 'sort_order'])
      .where('key', '=', key)
      .executeTakeFirstOrThrow();

  beforeAll(async () => {
    Logger.overrideLogger(['error']);
    tdb = await createTestDatabase();
    dir = await mkdtemp(join(tmpdir(), 'oecp-frameworks-'));
    const tokens = await createTestTokens();
    const moduleRef = await Test.createTestingModule({
      controllers: [CompetenceFrameworksController],
      providers: [
        { provide: KYSELY, useValue: tdb.db },
        { provide: AdminTokenVerifier, useValue: tokens.verifier },
        { provide: ORGANIZATION_DIRECTORY, useClass: KyselyOrganizationDirectory },
        { provide: COMPETENCE_FRAMEWORKS_DIR, useValue: dir },
        AdminJwtGuard,
        CompetenceFrameworksAdminService,
        { provide: APP_FILTER, useClass: ProblemDetailsFilter },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    const sign = async (sub: string, claims: Record<string, unknown>) =>
      `Bearer ${await tokens.sign({ ...BASE_CLAIMS, ...claims }, sub)}`;
    auth.alliance = await sign(ALLIANCE_SUB, { roles: ['alliance_admin'], org_id: ORG.aurora });
    auth.partner = await sign(UIBK_SUB, {
      roles: ['partner_admin'],
      org_id: ORG.uibk,
      idp: 'uibk',
    });
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await tdb?.drop();
    await rm(dir, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await tdb.db.deleteFrom('audit_log').execute();
    await tdb.db.deleteFrom('course_competences').execute();
    await tdb.db.deleteFrom('courses').execute();
    await tdb.db.deleteFrom('competence_term_broader').execute();
    await tdb.db.deleteFrom('competence_terms').execute();
    await tdb.db.deleteFrom('competence_frameworks').execute();
    await tdb.db.updateTable('organizations').set({ deleted_at: null }).execute();
  });

  const insertCourses = async () => {
    const course = (values: Record<string, unknown>) =>
      tdb.db
        .insertInto('courses')
        .values({ source_channel: 'csv', ects: 4, ...values } as never)
        .execute();
    await course({ id: COURSE.published, organization_id: ORG.uibk, ext_id: 'B-1' });
    await course({ id: COURSE.draft, organization_id: ORG.uibk, ext_id: 'D-1' });
    await course({ id: COURSE.deletedCourse, organization_id: ORG.uibk, ext_id: 'X-1' });
    await course({ id: COURSE.deletedOrg, organization_id: ORG.urv, ext_id: 'U-1' });
    await course({ id: COURSE.second, organization_id: ORG.aurora, ext_id: 'A-1' });
    const published = [COURSE.published, COURSE.deletedCourse, COURSE.deletedOrg, COURSE.second];
    await tdb.db
      .insertInto('course_texts')
      .values([
        { course_id: COURSE.published, lang: 'de', title: 'Deutscher Titel' },
        ...published.map((courseId) => ({
          course_id: courseId,
          lang: 'en',
          title: courseId === COURSE.published ? 'English title' : `Title ${courseId}`,
        })),
      ] as never)
      .execute();
    // The Handbook trigger wants an English text before a course is published.
    await tdb.db
      .updateTable('courses')
      .set({ status: 'published' })
      .where('id', 'in', published)
      .execute();
    await tdb.db
      .updateTable('courses')
      .set({ deleted_at: '2026-09-01T00:00:00Z' })
      .where('id', '=', COURSE.deletedCourse)
      .execute();
  };

  describe('access', () => {
    it.each([
      ['GET', api],
      ['PATCH', `${api}/testcomp`],
    ])('%s %s needs a bearer token', async (method, url) => {
      const res = await http()[method.toLowerCase() as 'get'](url).expect(401);
      expect(code(res)).toBe('oecp.auth.missing_token');
    });

    it('refuses partner_admin', async () => {
      await http().get(api).set('Authorization', auth.partner).expect(403);
      await http()
        .patch(`${api}/testcomp`)
        .set('Authorization', auth.partner)
        .send({ enabled: true })
        .expect(403);
    });
  });

  describe('GET', () => {
    it('lists every framework by sort_order then key, with term counts', async () => {
      await seedCompetenceFramework(tdb.db, { key: 'beta', sort_order: 1 });
      await seedCompetenceFramework(tdb.db, { key: 'alpha', sort_order: 1, enabled: false });
      await seedCompetenceFramework(tdb.db, { key: 'zeta', sort_order: 0 });
      const items = await list();
      expect(items.map((i) => i.key)).toEqual(['zeta', 'alpha', 'beta']);
      expect(items[1]?.enabled).toBe(false);
      expect(items[0]?.terms).toEqual({ active: 6, assignable: 4, obsolete: 1 });
      expect(items[0]?.imported_at).toMatch(/^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:\d\d)$/);
    });

    it('is empty without frameworks', async () => {
      expect(await list()).toEqual([]);
    });

    it('counts only published courses in coverage', async () => {
      await seedCompetenceFramework(tdb.db);
      await insertCourses();
      await tagCourse(tdb.db, COURSE.published, ['1.1', '2.2']);
      await tagCourse(tdb.db, COURSE.draft, ['1.1']);
      await tagCourse(tdb.db, COURSE.deletedCourse, ['1.1']);
      await tagCourse(tdb.db, COURSE.deletedOrg, ['1.2']);
      await tdb.db
        .updateTable('organizations')
        .set({ deleted_at: new Date() })
        .where('id', '=', ORG.urv)
        .execute();
      // Published, tagged only with an obsolete term: still tagged.
      await tagCourse(tdb.db, COURSE.second, ['2.9']);
      const [item] = await list();
      expect(item?.coverage).toEqual({ tagged_courses: 2, published_courses: 2 });
    });

    it('reports the shipped version only for a valid file of the same framework', async () => {
      await seedCompetenceFramework(tdb.db, { key: 'withfile' });
      await seedCompetenceFramework(tdb.db, { key: 'otherkey' });
      await seedCompetenceFramework(tdb.db, { key: 'nofile' });
      await seedCompetenceFramework(tdb.db, { key: 'badjson' });
      await writeFile(join(dir, 'withfile.json'), JSON.stringify(frameworkFile('withfile', '2.0')));
      await writeFile(join(dir, 'otherkey.json'), JSON.stringify(frameworkFile('another', '2.0')));
      await writeFile(join(dir, 'badjson.json'), '{ not json');
      const byKey = Object.fromEntries((await list()).map((i) => [i.key, i.shipped_version]));
      expect(byKey).toEqual({
        badjson: null,
        nofile: null,
        otherkey: null,
        withfile: '2.0',
      });
    });

    it('returns the last import report', async () => {
      await seedCompetenceFramework(tdb.db);
      const [before] = await list();
      expect(before?.last_import_report).toBeNull();
      const report = {
        key: 'testcomp',
        version: '1.0',
        previous_version: null,
        created: 7,
        updated: 0,
        unchanged: 0,
        obsoleted: [],
        reactivated: [],
      };
      await tdb.db
        .updateTable('competence_frameworks')
        .set({ last_import_report: JSON.stringify(report) as never })
        .execute();
      const [after] = await list();
      expect(after?.last_import_report).toEqual(report);
    });

    it('lists obsolete terms still in use with their courses', async () => {
      await seedCompetenceFramework(tdb.db);
      await insertCourses();
      await tagCourse(tdb.db, COURSE.published, ['2.9']);
      await tagCourse(tdb.db, COURSE.draft, ['2.9']);
      await tagCourse(tdb.db, COURSE.deletedCourse, ['2.9']);
      await tagCourse(tdb.db, COURSE.second, ['1.1']);
      const [item] = await list();
      expect(item?.obsolete_in_use).toHaveLength(1);
      const term = item?.obsolete_in_use[0];
      expect(term).toMatchObject({
        code: '2.9',
        label: { en: 'Retired competence' },
        replaced_by: ['2.2'],
        course_count: 2,
      });
      expect(term?.courses).toEqual([
        {
          id: COURSE.published,
          ext_id: 'B-1',
          organization_id: ORG.uibk,
          organization_slug: expect.any(String),
          title: 'English title',
        },
        {
          id: COURSE.draft,
          ext_id: 'D-1',
          organization_id: ORG.uibk,
          organization_slug: expect.any(String),
          title: null,
        },
      ]);
    });

    it('lists at most 20 courses per obsolete term but counts them all', async () => {
      await seedCompetenceFramework(tdb.db);
      for (let n = 0; n < 22; n++) {
        const courseId = id(100 + n);
        await tdb.db
          .insertInto('courses')
          .values({
            id: courseId,
            organization_id: ORG.uibk,
            ext_id: `E-${String(n).padStart(2, '0')}`,
            source_channel: 'csv',
            ects: 3,
          } as never)
          .execute();
        await tagCourse(tdb.db, courseId, ['2.9']);
      }
      const term = (await list())[0]?.obsolete_in_use[0];
      expect(term?.course_count).toBe(22);
      expect(term?.courses).toHaveLength(20);
      expect(term?.courses[0]?.ext_id).toBe('E-00');
    });
  });

  describe('PATCH', () => {
    it('turning a switch on enables the framework', async () => {
      await seedCompetenceFramework(tdb.db, { enabled: false });
      const res = await patch('testcomp', { filterable: true }).expect(200);
      expect(adminCompetenceFramework.parse(res.body)).toMatchObject({
        key: 'testcomp',
        enabled: true,
        filterable: true,
        show_as_tag: false,
      });
      await patch('testcomp', { show_as_tag: true }).expect(200);
      expect(await row('testcomp')).toMatchObject({
        enabled: true,
        filterable: true,
        show_as_tag: true,
      });
    });

    it('disabling turns both switches off and satisfies the DB check', async () => {
      await seedCompetenceFramework(tdb.db);
      const res = await patch('testcomp', { enabled: false }).expect(200);
      expect(res.body).toMatchObject({ enabled: false, filterable: false, show_as_tag: false });
      expect(await row('testcomp')).toMatchObject({
        enabled: false,
        filterable: false,
        show_as_tag: false,
      });
      const [entry] = await audit();
      expect(entry?.changes).toEqual({
        key: 'testcomp',
        enabled: { from: true, to: false },
        filterable: { from: true, to: false },
        show_as_tag: { from: true, to: false },
      });
    });

    it('turns a single switch off without disabling the framework', async () => {
      await seedCompetenceFramework(tdb.db);
      await patch('testcomp', { filterable: false }).expect(200);
      expect(await row('testcomp')).toMatchObject({
        enabled: true,
        filterable: false,
        show_as_tag: true,
      });
    });

    it('changes sort_order and returns the same shape as GET', async () => {
      await seedCompetenceFramework(tdb.db);
      const res = await patch('testcomp', { sort_order: 7 }).expect(200);
      expect(res.body).toEqual((await list())[0]);
      expect((res.body as { sort_order: number }).sort_order).toBe(7);
    });

    it('writes one audit row with from/to per change, none for a no-op', async () => {
      await seedCompetenceFramework(tdb.db);
      await patch('testcomp', { enabled: true, filterable: true, sort_order: 0 }).expect(200);
      expect(await audit()).toHaveLength(0);
      await patch('testcomp', { sort_order: 3, show_as_tag: false }).expect(200);
      const entries = await audit();
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        actor_sub: ALLIANCE_SUB,
        actor_org_id: ORG.aurora,
        entity_type: 'competence_framework',
        entity_id: null,
        changes: {
          key: 'testcomp',
          sort_order: { from: 0, to: 3 },
          show_as_tag: { from: true, to: false },
        },
      });
    });

    it('answers 404 for an unknown or malformed key', async () => {
      expect(code(await patch('nothere', { enabled: true }).expect(404))).toBe(
        'oecp.request.not_found',
      );
      expect(code(await patch('Bad-Key', { enabled: true }).expect(404))).toBe(
        'oecp.request.not_found',
      );
      expect(await audit()).toHaveLength(0);
    });

    it('rejects an empty body and a disabled framework with a switch on', async () => {
      await seedCompetenceFramework(tdb.db);
      expect(code(await patch('testcomp', {}).expect(400))).toBe('oecp.request.validation_failed');
      await patch('testcomp', { enabled: false, filterable: true }).expect(400);
      await patch('testcomp', { unknown: 1 }).expect(400);
      expect(await audit()).toHaveLength(0);
    });
  });
});
