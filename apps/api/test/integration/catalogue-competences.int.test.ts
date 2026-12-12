// SPDX-License-Identifier: EUPL-1.2
import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { courseSearchResponse, publicCourseDetail, referenceResponse } from '@oecp/schemas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { COURSE, FIXTURE_NOW, insertCatalogueFixture } from '../support/catalogue-fixture.js';
import {
  seedCompetenceFramework,
  tagCourse,
  TEST_FRAMEWORK_KEY,
  TEST_TERM_URI,
} from '../support/competence-fixture.js';
import { createReadApiApp } from '../support/read-api-app.js';
import {
  createTestDatabase,
  describeWithDatabase,
  type TestDatabase,
} from '../support/test-database.js';

const TC = TEST_FRAMEWORK_KEY;

/**
 * Competence frameworks in the public catalogue and the OEAPI read API (ADR-0019).
 * Frameworks: `testcomp` (enabled, filterable, tags shown), `other` (the same,
 * second in order), `quiet` (enabled, neither filterable nor shown as tag) and
 * `offfw` (disabled).
 */
describe.runIf(describeWithDatabase === 'run')('competences in the read APIs (PostgreSQL)', () => {
  let tdb: TestDatabase;
  let app: INestApplication;
  const http = () => request(app.getHttpServer());

  /** Every published course, past offerings included: A, B, C and F. */
  async function search(query = '') {
    const res = await http()
      .get(`/api/public/v1/courses?upcoming=false${query ? `&${query}` : ''}`)
      .expect(200);
    return courseSearchResponse.parse(res.body);
  }
  const ids = async (query = '') => (await search(query)).items.map((i) => i.id).sort();
  const sorted = (...list: string[]) => [...list].sort();

  beforeAll(async () => {
    tdb = await createTestDatabase();
    await insertCatalogueFixture(tdb.db);
    await seedCompetenceFramework(tdb.db);
    await seedCompetenceFramework(tdb.db, { key: 'other', version: '2.0', sort_order: 1 });
    await seedCompetenceFramework(tdb.db, {
      key: 'quiet',
      filterable: false,
      show_as_tag: false,
      sort_order: 2,
    });
    await seedCompetenceFramework(tdb.db, { key: 'offfw', enabled: false, sort_order: 3 });
    await tagCourse(tdb.db, COURSE.A, ['1.1', '2.1']);
    await tagCourse(tdb.db, COURSE.A, ['1.1'], 'other');
    await tagCourse(tdb.db, COURSE.A, ['1.2'], 'quiet');
    await tagCourse(tdb.db, COURSE.A, ['1.1'], 'offfw');
    await tagCourse(tdb.db, COURSE.B, ['1.2', '2.9']);
    await tagCourse(tdb.db, COURSE.C, ['2.9']);
    await tagCourse(tdb.db, COURSE.C, ['1.2'], 'other');
    await tagCourse(tdb.db, COURSE.D, ['1.1']); // a draft: never counted
    app = await createReadApiApp(tdb.db, FIXTURE_NOW);
  });

  afterAll(async () => {
    await app?.close();
    await tdb?.drop();
  });

  describe('GET /reference', () => {
    it('lists the enabled frameworks only, by sort order, with attribution and active terms', async () => {
      const res = await http().get('/api/public/v1/reference').expect(200);
      const body = referenceResponse.parse(res.body);
      expect(body.competence_frameworks.map((f) => f.key)).toEqual([TC, 'other', 'quiet']);
      const [first, second] = body.competence_frameworks;
      expect(first).toMatchObject({
        key: TC,
        version: '1.0',
        licence: 'CC-BY-4.0',
        filterable: true,
        show_as_tag: true,
        attribution: {
          text: { en: 'Test framework testcomp, © Example, 2026' },
          licence_url: 'https://creativecommons.org/licenses/by/4.0/',
          changes: null,
        },
      });
      expect(second).toMatchObject({ key: 'other', version: '2.0' });
      // The obsolete 2.9 is not offered.
      expect(first!.terms.map((t) => t.code)).toEqual(['1', '1.1', '1.2', '2', '2.1', '2.2']);
      expect(first!.terms[0]).toMatchObject({ kind: 'area', assignable: false, parents: [] });
      expect(first!.terms[1]).toMatchObject({
        kind: 'competence',
        assignable: true,
        parents: ['1'],
      });
      expect(first!.terms[4]).toMatchObject({ uri: TEST_TERM_URI, parents: ['2'] });
    });
  });

  describe('competence filter', () => {
    it('filters by one competence, never counting drafts', async () => {
      expect(await ids(`competence=${TC}:1.1`)).toEqual([COURSE.A]);
    });

    it('ORs the values of one framework', async () => {
      expect(await ids(`competence=${TC}:1.1&competence=${TC}:1.2`)).toEqual(
        sorted(COURSE.A, COURSE.B),
      );
    });

    it('ANDs frameworks', async () => {
      expect(await ids(`competence=${TC}:1.1&competence=other:1.1`)).toEqual([COURSE.A]);
      expect(await ids(`competence=${TC}:1.1&competence=other:1.2`)).toEqual([]);
      expect(await ids(`competence=${TC}:2&competence=other:1.2`)).toEqual([COURSE.C]);
    });

    it('matches an area through its descendants, obsolete ones included', async () => {
      expect(await ids(`competence=${TC}:1`)).toEqual(sorted(COURSE.A, COURSE.B));
      // C is tagged only with the obsolete 2.9.
      expect(await ids(`competence=${TC}:2`)).toEqual(sorted(COURSE.A, COURSE.B, COURSE.C));
    });

    it('matches nothing for a code that is unknown, obsolete or not of the framework', async () => {
      expect(await ids(`competence=${TC}:9.9`)).toEqual([]);
      expect(await ids(`competence=${TC}:2.9`)).toEqual([]);
      expect(await ids(`competence=${TC}:1.1&competence=${TC}:9.9`)).toEqual([COURSE.A]);
      expect((await search(`competence=${TC}:9.9`)).total).toBe(0);
    });

    it('ignores frameworks that are disabled or unknown', async () => {
      const all = await ids();
      expect(all).toEqual(sorted(COURSE.A, COURSE.B, COURSE.C, COURSE.F));
      expect(await ids('competence=offfw:1.1')).toEqual(all);
      expect(await ids('competence=nofw:1.1')).toEqual(all);
    });

    it('honours the filter of a framework that is enabled but not filterable, without a facet', async () => {
      const body = await search('competence=quiet:1.2');
      expect(body.items.map((i) => i.id)).toEqual([COURSE.A]);
      expect(Object.keys(body.facets.competences)).toEqual([TC, 'other']);
    });

    it('combines with the other filters', async () => {
      expect(await ids(`competence=${TC}:2&partner=uibk`)).toEqual(sorted(COURSE.A, COURSE.C));
      expect(await ids(`competence=${TC}:2&partner=urv`)).toEqual([COURSE.B]);
      expect(await ids(`competence=${TC}:2&kind=bip`)).toEqual([COURSE.B]);
    });

    it('rejects a malformed value', async () => {
      await http().get('/api/public/v1/courses?competence=nocolon').expect(400);
    });
  });

  describe('facets', () => {
    it('counts courses per competence and per area, ordered by the framework terms', async () => {
      const { facets } = await search();
      expect(Object.keys(facets.competences)).toEqual([TC, 'other']);
      expect(facets.competences[TC]).toEqual([
        { value: '1', count: 2, label: { en: 'Area one' } },
        { value: '1.1', count: 1, label: { en: 'Competence one-one' } },
        { value: '1.2', count: 1, label: { en: 'Competence one-two' } },
        // A (2.1), B and C (the obsolete 2.9 counts under its area, not on its own).
        { value: '2', count: 3, label: { en: 'Area two' } },
        { value: '2.1', count: 1, label: { en: 'Competence two-one' } },
      ]);
      expect(facets.competences['other']).toEqual([
        { value: '1', count: 2, label: { en: 'Area one' } },
        { value: '1.1', count: 1, label: { en: 'Competence one-one' } },
        { value: '1.2', count: 1, label: { en: 'Competence one-two' } },
      ]);
    });

    it('counts a course once per area even when tagged with several of its competences', async () => {
      await tagCourse(tdb.db, COURSE.F, ['1.1', '1.2']);
      try {
        const { facets } = await search();
        expect(facets.competences[TC]![0]).toMatchObject({ value: '1', count: 3 });
      } finally {
        await tdb.db.deleteFrom('course_competences').where('course_id', '=', COURSE.F).execute();
      }
    });

    it('omits the own filter of a framework and applies the others', async () => {
      const own = await search(`competence=${TC}:2.1`);
      expect(own.items.map((i) => i.id)).toEqual([COURSE.A]);
      // testcomp ignores its own filter: B (1.2) still counts.
      expect(own.facets.competences[TC]!.map((f) => [f.value, f.count])).toEqual([
        ['1', 2],
        ['1.1', 1],
        ['1.2', 1],
        ['2', 3],
        ['2.1', 1],
      ]);
      // other is restricted to the results: A only.
      expect(own.facets.competences['other']!.map((f) => [f.value, f.count])).toEqual([
        ['1', 1],
        ['1.1', 1],
      ]);
      const partner = await search(`competence=${TC}:1.1&partner=urv`);
      expect(partner.items).toEqual([]);
      // The partner filter applies to the testcomp facet: urv has B only.
      expect(partner.facets.competences[TC]!.map((f) => [f.value, f.count])).toEqual([
        ['1', 1],
        ['1.2', 1],
        ['2', 1],
      ]);
    });

    it('keeps an empty list for a filterable framework without courses in the result', async () => {
      const body = await search(`kind=other&competence=other:1.2`);
      expect(body.items).toEqual([]);
      expect(body.facets.competences).toEqual({ [TC]: [], other: [] });
    });

    it('is an empty object when no framework is filterable', async () => {
      await tdb.db
        .updateTable('competence_frameworks')
        .set({ filterable: false })
        .where('key', 'in', [TC, 'other'])
        .execute();
      try {
        expect((await search()).facets.competences).toEqual({});
      } finally {
        await tdb.db
          .updateTable('competence_frameworks')
          .set({ filterable: true })
          .where('key', 'in', [TC, 'other'])
          .execute();
      }
    });
  });

  describe('tags on courses', () => {
    const tag = (
      framework: string,
      code: string,
      status = 'active',
      uri: string | null = null,
    ) => ({
      framework,
      code,
      uri,
      label: { en: expect.any(String) },
      status,
    });

    it('puts on cards the tags of enabled frameworks shown as tags, in framework and term order', async () => {
      const body = await search();
      const a = body.items.find((i) => i.id === COURSE.A)!;
      expect(a.competences).toEqual([
        tag(TC, '1.1'),
        tag(TC, '2.1', 'active', TEST_TERM_URI),
        tag('other', '1.1'),
      ]);
      expect(body.items.find((i) => i.id === COURSE.B)!.competences).toEqual([
        tag(TC, '1.2'),
        tag(TC, '2.9', 'obsolete'),
      ]);
      expect(body.items.find((i) => i.id === COURSE.F)!.competences).toEqual([]);
    });

    it('puts on the course page every tag of the enabled frameworks, obsolete ones included', async () => {
      const get = async (id: string) =>
        publicCourseDetail.parse(
          (await http().get(`/api/public/v1/courses/${id}`).expect(200)).body,
        );
      expect((await get(COURSE.A)).competences).toEqual([
        tag(TC, '1.1'),
        tag(TC, '2.1', 'active', TEST_TERM_URI),
        tag('other', '1.1'),
        tag('quiet', '1.2'),
      ]);
      expect((await get(COURSE.C)).competences).toEqual([
        tag(TC, '2.9', 'obsolete'),
        tag('other', '1.2'),
      ]);
      expect((await get(COURSE.F)).competences).toEqual([]);
    });

    it('never returns the tags of a disabled framework', async () => {
      const body = await search();
      const text = JSON.stringify(body);
      expect(text).not.toContain('offfw');
      const detail = await http().get(`/api/public/v1/courses/${COURSE.A}`).expect(200);
      expect(JSON.stringify(detail.body)).not.toContain('offfw');
    });
  });

  describe('OEAPI v5 ext.oecp.competences', () => {
    const course = async (id: string) =>
      (await http().get(`/oeapi/v5/courses/${id}`).expect(200)).body as {
        ext: { oecp: { competences: unknown[] } };
      };

    it('lists the tags of every enabled framework with the framework version', async () => {
      expect((await course(COURSE.A)).ext.oecp.competences).toEqual([
        {
          framework: TC,
          frameworkVersion: '1.0',
          code: '1.1',
          uri: null,
          label: { en: 'Competence one-one' },
          status: 'active',
        },
        {
          framework: TC,
          frameworkVersion: '1.0',
          code: '2.1',
          uri: TEST_TERM_URI,
          label: { en: 'Competence two-one' },
          status: 'active',
        },
        {
          framework: 'other',
          frameworkVersion: '2.0',
          code: '1.1',
          uri: null,
          label: { en: 'Competence one-one' },
          status: 'active',
        },
        {
          framework: 'quiet',
          frameworkVersion: '1.0',
          code: '1.2',
          uri: null,
          label: { en: 'Competence one-two' },
          status: 'active',
        },
      ]);
    });

    it('keeps obsolete terms with their status, and is [] for an untagged course', async () => {
      const b = (await course(COURSE.B)).ext.oecp.competences;
      expect(b).toMatchObject([{ code: '1.2' }, { code: '2.9', status: 'obsolete' }]);
      expect((await course(COURSE.F)).ext.oecp.competences).toEqual([]);
    });

    it('returns the tags in the course list too, one course at a time', async () => {
      const res = await http().get('/oeapi/v5/courses').expect(200);
      const items = res.body.items as {
        courseId: string;
        ext: { oecp: { competences: unknown[] } };
      }[];
      expect(items.length).toBeGreaterThan(1);
      const a = items.find((i) => i.courseId === COURSE.A);
      expect(a?.ext.oecp.competences).toHaveLength(4);
      for (const item of items) expect(Array.isArray(item.ext.oecp.competences)).toBe(true);
    });
  });
});
