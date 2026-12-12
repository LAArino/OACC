// SPDX-License-Identifier: EUPL-1.2
import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { adminCourse, adminReference, type Course } from '@oecp/schemas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AdminJwtGuard } from '../../src/admin/auth/admin-jwt.guard.js';
import { AdminTokenVerifier } from '../../src/admin/auth/admin-token-verifier.js';
import {
  KyselyOrganizationDirectory,
  ORGANIZATION_DIRECTORY,
} from '../../src/admin/auth/organization-directory.js';
import { CoursesController } from '../../src/admin/courses/courses.controller.js';
import { CoursesRepository } from '../../src/admin/courses/courses.repository.js';
import { CoursesService } from '../../src/admin/courses/courses.service.js';
import { OrganizationAccess } from '../../src/admin/integrations/organization-access.js';
import { ProblemDetailsFilter } from '../../src/common/problem-details.filter.js';
import { KYSELY } from '../../src/db/db.module.js';
import { CanonicalWriter } from '../../src/ingestion/canonical-writer.service.js';
import { CsvAdapter } from '../../src/ingestion/csv/csv.adapter.js';
import type { WriteContext } from '../../src/ingestion/ports/canonical-writer.js';
import { BASE_CLAIMS, createTestTokens } from '../support/admin-tokens.js';
import {
  seedCompetenceFramework,
  storedCompetences,
  tagCourse,
  TEST_TERM_URI,
} from '../support/competence-fixture.js';
import {
  createTestDatabase,
  describeWithDatabase,
  ORG,
  type TestDatabase,
} from '../support/test-database.js';

const ALLIANCE_SUB = '22222222-2222-4222-8222-222222222222';
const UIBK_SUB = '44444444-4444-4444-8444-444444444444';

const courseBody = (patch: Record<string, unknown> = {}) => ({
  ext_id: 'AUR-COMP-1',
  kind: 'course',
  levels: ['master'],
  ects: 5,
  isced_codes: [{ code: '0613', is_primary: true }],
  texts: { en: { title: 'Competent course' } },
  ...patch,
});

const harvested = (patch: Partial<Course> = {}): Course => ({
  ext_id: 'UIBK-COMP',
  source_ref: 'c-comp',
  status: 'published',
  kind: 'course',
  ects: 7.5,
  level: 'master',
  levels: ['master'],
  eqf_level: 7,
  teaching_hours: null,
  teaching_unit_ext_id: null,
  info_url: 'https://uibk.example/comp',
  contact_email: 'aurora@uibk.example',
  isced_codes: ['0613'],
  instructors: [],
  attributes: {},
  texts: {
    en: {
      title: 'Harvested',
      abstract: 'Text.',
      description: null,
      learning_outcomes: null,
      prerequisites: null,
      assessment: null,
      keywords: [],
      is_machine_translated: false,
    },
  },
  ...patch,
});

describe.runIf(describeWithDatabase === 'run')('Competence tags in the admin course API', () => {
  let tdb: TestDatabase;
  let app: INestApplication;
  let writer: CanonicalWriter;
  const auth = { alliance: '', uibk: '' };
  const api = '/api/admin/v1';
  const as = (token: string) => ({
    get: (url: string) => request(app.getHttpServer()).get(url).set('Authorization', token),
    post: (url: string, body: object = {}) =>
      request(app.getHttpServer()).post(url).set('Authorization', token).send(body),
    put: (url: string, body: object) =>
      request(app.getHttpServer()).put(url).set('Authorization', token).send(body),
    patch: (url: string, body: object) =>
      request(app.getHttpServer()).patch(url).set('Authorization', token).send(body),
  });

  const create = (patch: Record<string, unknown>) =>
    as(auth.alliance).post(`${api}/organizations/${ORG.aurora}/courses`, courseBody(patch));
  const refs = (course: { competences: { framework: string; code: string }[] }) =>
    course.competences.map((c) => `${c.framework}:${c.code}`);
  const setFramework = (key: string, enabled: boolean) =>
    tdb.db
      .updateTable('competence_frameworks')
      .set({ enabled, filterable: enabled, show_as_tag: enabled })
      .where('key', '=', key)
      .execute();

  beforeAll(async () => {
    Logger.overrideLogger(['error']);
    tdb = await createTestDatabase();
    const tokens = await createTestTokens();
    const moduleRef = await Test.createTestingModule({
      controllers: [CoursesController],
      providers: [
        { provide: KYSELY, useValue: tdb.db },
        { provide: AdminTokenVerifier, useValue: tokens.verifier },
        { provide: ORGANIZATION_DIRECTORY, useClass: KyselyOrganizationDirectory },
        AdminJwtGuard,
        OrganizationAccess,
        CoursesService,
        CoursesRepository,
        CanonicalWriter,
        CsvAdapter,
        { provide: APP_FILTER, useClass: ProblemDetailsFilter },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    writer = moduleRef.get(CanonicalWriter);
    auth.alliance = `Bearer ${await tokens.sign(
      { ...BASE_CLAIMS, roles: ['alliance_admin'], org_id: ORG.aurora },
      ALLIANCE_SUB,
    )}`;
    auth.uibk = `Bearer ${await tokens.sign(
      { ...BASE_CLAIMS, roles: ['partner_admin'], org_id: ORG.uibk, idp: 'uibk' },
      UIBK_SUB,
    )}`;
    await seedCompetenceFramework(tdb.db);
    await seedCompetenceFramework(tdb.db, { key: 'offcomp', enabled: false, sort_order: 5 });
    await tdb.db
      .insertInto('partner_integrations')
      .values({
        organization_id: ORG.uibk,
        authoritative_channel: 'oeapi',
        access_mode: 'direct',
        base_url: 'https://oeapi.uibk.example',
      })
      .execute();
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await tdb?.drop();
  });

  it('lists every loaded framework, enabled or not, in the course form reference', async () => {
    const res = await as(auth.alliance)
      .get(`${api}/organizations/${ORG.aurora}/reference`)
      .expect(200);
    const reference = adminReference.parse(res.body);
    expect(reference.competence_frameworks.map((f) => [f.key, f.enabled])).toEqual([
      ['testcomp', true],
      ['offcomp', false],
    ]);
    const test = reference.competence_frameworks[0];
    expect(test?.terms.map((t) => t.code)).toEqual(['1', '1.1', '1.2', '2', '2.1', '2.2', '2.9']);
    expect(test?.terms.find((t) => t.code === '2.9')).toMatchObject({ status: 'obsolete' });
    expect(test?.terms.find((t) => t.code === '1')).toMatchObject({ assignable: false });
    expect(reference.competence_frameworks[1]?.terms).toHaveLength(7);
  });

  describe('form (write organization)', () => {
    let id = '';

    it('creates a course with tags, resolving URIs', async () => {
      const res = await create({ competences: ['testcomp:1.2', TEST_TERM_URI, 'testcomp:1.2'] });
      expect(res.status).toBe(201);
      const course = adminCourse.parse(res.body);
      id = course.id;
      expect(refs(course)).toEqual(['testcomp:1.2', 'testcomp:2.1']);
      expect(course.competences[0]).toEqual({
        framework: 'testcomp',
        code: '1.2',
        uri: null,
        label: { en: 'Competence one-two' },
        status: 'active',
      });
      expect(course.competences[1]?.uri).toBe(TEST_TERM_URI);
    });

    it('answers 422 with a pointer for each of the four codes', async () => {
      const cases: [string, string][] = [
        ['testcomp:9.9', 'oecp.content.unknown_competence'],
        ['testcomp:1', 'oecp.content.competence_not_assignable'],
        ['testcomp:2.9', 'oecp.content.obsolete_competence'],
        ['offcomp:1.1', 'oecp.content.competence_framework_disabled'],
      ];
      for (const [ref, code] of cases) {
        const res = await create({
          ext_id: 'AUR-BAD',
          competences: ['testcomp:1.1', ref],
        }).expect(422);
        expect(res.body.errors).toHaveLength(1);
        expect(res.body.errors[0]).toMatchObject({ code, pointer: '/competences/1' });
        // A replace is checked the same way.
        const put = await as(auth.alliance)
          .put(`${api}/courses/${id}`, courseBody({ competences: [ref] }))
          .expect(422);
        expect(put.body.errors[0]).toMatchObject({ code, pointer: '/competences/0' });
      }
      expect(
        refs(adminCourse.parse((await as(auth.alliance).get(`${api}/courses/${id}`)).body)),
      ).toEqual(['testcomp:1.2', 'testcomp:2.1']);
    });

    it('leaves the tags alone when competences is absent, and replaces or empties them', async () => {
      const createdAt = async () =>
        (
          await tdb.db
            .selectFrom('course_competences as cc')
            .innerJoin('competence_terms as t', 't.id', 'cc.term_id')
            .select(['t.code', 'cc.created_at'])
            .where('cc.course_id', '=', id)
            .execute()
        ).find((r) => r.code === '1.2')?.created_at;
      const before = await createdAt();

      const untouched = await as(auth.alliance)
        .put(`${api}/courses/${id}`, courseBody({ ects: 6 }))
        .expect(200);
      expect(refs(adminCourse.parse(untouched.body))).toEqual(['testcomp:1.2', 'testcomp:2.1']);

      // Status changes re-upsert the course without sending tags.
      const status = await as(auth.alliance)
        .post(`${api}/courses/${id}/status`, { status: 'draft' })
        .expect(200);
      expect(refs(adminCourse.parse(status.body))).toEqual(['testcomp:1.2', 'testcomp:2.1']);

      const replaced = await as(auth.alliance)
        .put(
          `${api}/courses/${id}`,
          courseBody({ ects: 6, competences: ['testcomp:1.2', 'testcomp:2.2'] }),
        )
        .expect(200);
      expect(refs(adminCourse.parse(replaced.body))).toEqual(['testcomp:1.2', 'testcomp:2.2']);
      expect(await createdAt()).toEqual(before);

      const audit = await tdb.db
        .selectFrom('audit_log')
        .select('changes')
        .where('entity_id', '=', id)
        .where('action', '=', 'course.update')
        .orderBy('id', 'desc')
        .execute();
      expect((audit[0]?.changes as { fields: string[] }).fields).toEqual(['competences']);

      const emptied = await as(auth.alliance)
        .put(`${api}/courses/${id}`, courseBody({ ects: 6, competences: [] }))
        .expect(200);
      expect(adminCourse.parse(emptied.body).competences).toEqual([]);
    });

    it('does not show, touch or remove the tags of a disabled framework', async () => {
      await tagCourse(tdb.db, id, ['1.1'], 'offcomp');
      await tagCourse(tdb.db, id, ['1.1']);
      const read = adminCourse.parse((await as(auth.alliance).get(`${api}/courses/${id}`)).body);
      expect(refs(read)).toEqual(['testcomp:1.1']);
      // (Tags written behind the writer's back: the course content must differ to be rewritten.)
      const put = await as(auth.alliance)
        .put(`${api}/courses/${id}`, courseBody({ ects: 7, competences: [] }))
        .expect(200);
      expect(adminCourse.parse(put.body).competences).toEqual([]);
      expect(await storedCompetences(tdb.db, id)).toEqual(['offcomp:1.1']);
    });

    it('keeps an obsolete tag the course has (shown with its status), and can remove it', async () => {
      await tagCourse(tdb.db, id, ['2.9']);
      const read = adminCourse.parse((await as(auth.alliance).get(`${api}/courses/${id}`)).body);
      expect(read.competences).toMatchObject([{ code: '2.9', status: 'obsolete' }]);
      const kept = await as(auth.alliance)
        .put(
          `${api}/courses/${id}`,
          courseBody({ ects: 8, competences: ['testcomp:2.9', 'testcomp:1.1'] }),
        )
        .expect(200);
      expect(refs(adminCourse.parse(kept.body))).toEqual(['testcomp:1.1', 'testcomp:2.9']);
      const removed = await as(auth.alliance)
        .put(`${api}/courses/${id}`, courseBody({ ects: 9, competences: ['testcomp:1.1'] }))
        .expect(200);
      expect(refs(adminCourse.parse(removed.body))).toEqual(['testcomp:1.1']);
      // Not on another course.
      const other = await create({ ext_id: 'AUR-OTHER', competences: ['testcomp:2.9'] }).expect(
        422,
      );
      expect(other.body.errors[0].code).toBe('oecp.content.obsolete_competence');
    });
  });

  describe('overrides (OEAPI organization)', () => {
    let id = '';
    let ctx: WriteContext;
    const patch = (body: object) => as(auth.uibk).patch(`${api}/courses/${id}/overrides`, body);

    beforeAll(async () => {
      const run = await tdb.db
        .insertInto('sync_runs')
        .values({
          organization_id: ORG.uibk,
          channel: 'oeapi',
          trigger_kind: 'schedule',
          schema_version: 'oeapi-5.0',
          status: 'running',
          started_at: new Date(),
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      ctx = {
        syncRunId: run.id,
        organizationId: ORG.uibk,
        channel: 'oeapi',
        schemaVersion: 'oeapi-5.0',
        actor: 'system:harvester',
        now: new Date(),
      };
      id = (await writer.upsertCourse(ctx, harvested(), {})).entityId;
    });

    it('refuses new references with 422 and the pointer of the patch', async () => {
      const cases: [string, string][] = [
        ['nofw:1', 'oecp.content.unknown_competence'],
        ['testcomp:2', 'oecp.content.competence_not_assignable'],
        ['testcomp:2.9', 'oecp.content.obsolete_competence'],
        ['offcomp:1.2', 'oecp.content.competence_framework_disabled'],
      ];
      for (const [ref, code] of cases) {
        const res = await patch({ set: { competences: ['testcomp:1.1', ref] } }).expect(422);
        expect(res.body.errors[0]).toMatchObject({ code, pointer: '/set/competences/1' });
      }
    });

    it('sets the override, which survives the next harvest, and records it in the audit', async () => {
      const res = await patch({
        set: { competences: [TEST_TERM_URI, 'testcomp:1.1'] },
      }).expect(200);
      const course = adminCourse.parse(res.body);
      expect(refs(course)).toEqual(['testcomp:1.1', 'testcomp:2.1']);
      expect(course.overrides['competences']).toEqual(['testcomp:1.1', 'testcomp:2.1']);
      expect(course.override_meta['competences']).toBeDefined();

      const audit = await tdb.db
        .selectFrom('audit_log')
        .select('changes')
        .where('entity_id', '=', id)
        .where('action', '=', 'course.overrides')
        .execute();
      expect(audit).toHaveLength(1);
      expect(audit[0]?.changes).toMatchObject({
        set: ['competences'],
        fields: ['competences'],
      });

      await writer.upsertCourse(ctx, harvested({ ects: 9 }), {});
      const after = adminCourse.parse((await as(auth.uibk).get(`${api}/courses/${id}`)).body);
      expect(after.ects).toBe(9);
      expect(refs(after)).toEqual(['testcomp:1.1', 'testcomp:2.1']);
    });

    it('keeps an obsolete tag the course has when the override is set again', async () => {
      await tagCourse(tdb.db, id, ['2.9']);
      const res = await patch({ set: { competences: ['testcomp:2.9', 'testcomp:1.1'] } }).expect(
        200,
      );
      expect(refs(adminCourse.parse(res.body))).toEqual(['testcomp:1.1', 'testcomp:2.9']);
    });

    it('clears the override and removes the tags of enabled frameworks', async () => {
      await tagCourse(tdb.db, id, ['1.2'], 'offcomp');
      const res = await patch({ clear: ['competences'] }).expect(200);
      const course = adminCourse.parse(res.body);
      expect(course.competences).toEqual([]);
      expect(course.overrides).not.toHaveProperty('competences');
      expect(await storedCompetences(tdb.db, id)).toEqual(['offcomp:1.2']);
    });

    it('a stored override survives the disabling of its framework without failing the harvest', async () => {
      await patch({ set: { competences: ['testcomp:1.1'] } }).expect(200);
      await setFramework('testcomp', false);
      try {
        const res = await writer.upsertCourse(ctx, harvested({ ects: 10 }), {});
        expect(res.outcome).toBe('updated');
        const read = adminCourse.parse((await as(auth.uibk).get(`${api}/courses/${id}`)).body);
        expect(read.competences).toEqual([]);
        expect(read.overrides['competences']).toEqual(['testcomp:1.1']);
      } finally {
        await setFramework('testcomp', true);
      }
    });
  });
});
