// SPDX-License-Identifier: EUPL-1.2
import type { Course } from '@oecp/schemas';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CanonicalContentRejected,
  CanonicalWriter,
} from '../../src/ingestion/canonical-writer.service.js';
import { loadCompleteness } from '../../src/ingestion/handbook-completeness.js';
import { jcsSha256 } from '../../src/ingestion/jcs.js';
import type { WriteContext } from '../../src/ingestion/ports/canonical-writer.js';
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

const T0 = new Date('2026-12-01T03:00:00Z');

const course = (extId: string, patch: Partial<Course> = {}): Course => ({
  ext_id: extId,
  source_ref: null,
  status: 'draft',
  kind: 'course',
  ects: 5,
  level: 'master',
  levels: ['master'],
  attributes: {},
  eqf_level: 7,
  teaching_hours: null,
  teaching_unit_ext_id: null,
  info_url: null,
  contact_email: null,
  isced_codes: ['0613'],
  instructors: [],
  texts: {
    en: {
      title: `Course ${extId}`,
      abstract: null,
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

describe.runIf(describeWithDatabase === 'run')('Competence tags in CanonicalWriter', () => {
  let tdb: TestDatabase;
  let writer: CanonicalWriter;
  const runs: Record<'csv' | 'oeapi', WriteContext> = {} as never;

  async function newRun(channel: 'csv' | 'oeapi', actor: string): Promise<WriteContext> {
    const run = await tdb.db
      .insertInto('sync_runs')
      .values({
        organization_id: ORG.uibk,
        channel,
        trigger_kind: 'schedule',
        schema_version: channel === 'csv' ? 'csv-1.4' : 'oeapi-5.0',
        status: 'running',
        started_at: T0,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return {
      syncRunId: run.id,
      organizationId: ORG.uibk,
      channel,
      schemaVersion: channel === 'csv' ? 'csv-1.4' : 'oeapi-5.0',
      actor,
      now: T0,
    };
  }

  const rejection = async (promise: Promise<unknown>) => {
    const err = await promise.then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(CanonicalContentRejected);
    return (err as CanonicalContentRejected).errors;
  };

  const setFramework = (key: string, enabled: boolean) =>
    tdb.db
      .updateTable('competence_frameworks')
      .set({ enabled, filterable: enabled, show_as_tag: enabled })
      .where('key', '=', key)
      .execute();

  beforeAll(async () => {
    tdb = await createTestDatabase();
    writer = new CanonicalWriter(tdb.db);
    runs.csv = await newRun('csv', 'user-sub-1');
    runs.oeapi = await newRun('oeapi', 'system:harvester');
    await seedCompetenceFramework(tdb.db);
    await seedCompetenceFramework(tdb.db, { key: 'offcomp', enabled: false });
  }, 60_000);

  afterAll(async () => {
    await tdb?.drop();
  });

  describe('source values (CSV, form)', () => {
    it('stores references, resolves URIs, drops duplicates and records the actor', async () => {
      const res = await writer.upsertCourse(
        runs.csv,
        course('W-STORE', { competences: ['testcomp:1.2', TEST_TERM_URI, 'testcomp:1.2'] }),
        {},
      );
      expect(res.outcome).toBe('created');
      expect(await storedCompetences(tdb.db, res.entityId)).toEqual([
        'testcomp:1.2',
        'testcomp:2.1',
      ]);
      const rows = await tdb.db
        .selectFrom('course_competences')
        .select(['origin', 'created_by'])
        .where('course_id', '=', res.entityId)
        .execute();
      expect(rows).toEqual([
        { origin: 'manual', created_by: 'user-sub-1' },
        { origin: 'manual', created_by: 'user-sub-1' },
      ]);
    });

    it.each([
      ['unknown term', 'testcomp:9.9', 'oecp.content.unknown_competence'],
      ['not a reference', 'greenish', 'oecp.content.unknown_competence'],
      ['unknown framework', 'nofw:1.1', 'oecp.content.unknown_competence'],
      ['an area', 'testcomp:1', 'oecp.content.competence_not_assignable'],
      [
        'an obsolete term the course does not have',
        'testcomp:2.9',
        'oecp.content.obsolete_competence',
      ],
      ['a disabled framework', 'offcomp:1.1', 'oecp.content.competence_framework_disabled'],
    ])('rejects %s with %s at /competences/<index>', async (_name, ref, code) => {
      const errors = await rejection(
        writer.upsertCourse(
          runs.csv,
          course(`W-ERR-${code.slice(-8)}-${ref}`, { competences: ['testcomp:1.1', ref] }),
          {},
        ),
      );
      expect(errors).toHaveLength(1);
      expect(errors[0]).toMatchObject({ code, severity: 'error', pointer: '/competences/1' });
      // Nothing was written.
      expect(
        await tdb.db
          .selectFrom('courses')
          .select('id')
          .where('ext_id', 'like', 'W-ERR-%')
          .execute(),
      ).toHaveLength(0);
    });

    it('reports every bad reference, together with the other content errors', async () => {
      const errors = await rejection(
        writer.upsertCourse(
          runs.csv,
          course('W-MANY', {
            competences: ['testcomp:9.9', 'testcomp:1.1', 'testcomp:1'],
            attributes: { not_an_attribute: 1 } as never,
          }),
          {},
        ),
      );
      expect(errors.map((e) => e.pointer)).toEqual(
        expect.arrayContaining(['/competences/0', '/competences/2']),
      );
      expect(errors.some((e) => e.pointer?.startsWith('/attributes'))).toBe(true);
    });

    it('leaves the tags alone when the source sends none, and replaces them with a list', async () => {
      const first = await writer.upsertCourse(
        runs.csv,
        course('W-REPLACE', { competences: ['testcomp:1.1', 'testcomp:1.2'] }),
        {},
      );
      const id = first.entityId;
      const created = await tdb.db
        .selectFrom('course_competences as cc')
        .innerJoin('competence_terms as t', 't.id', 'cc.term_id')
        .select(['t.code', 'cc.created_at'])
        .where('cc.course_id', '=', id)
        .execute();
      const createdAt = (code: string) => created.find((r) => r.code === code)?.created_at;

      // Absent: another change to the course, tags untouched.
      await writer.upsertCourse(runs.csv, course('W-REPLACE', { ects: 6 }), {});
      expect(await storedCompetences(tdb.db, id)).toEqual(['testcomp:1.1', 'testcomp:1.2']);

      // A new list keeps the links that stay (and their created_at).
      await writer.upsertCourse(
        runs.csv,
        course('W-REPLACE', { ects: 6, competences: ['testcomp:1.2', 'testcomp:2.2'] }),
        {},
      );
      expect(await storedCompetences(tdb.db, id)).toEqual(['testcomp:1.2', 'testcomp:2.2']);
      const after = await tdb.db
        .selectFrom('course_competences as cc')
        .innerJoin('competence_terms as t', 't.id', 'cc.term_id')
        .select(['t.code', 'cc.created_at'])
        .where('cc.course_id', '=', id)
        .execute();
      expect(after.find((r) => r.code === '1.2')?.created_at).toEqual(createdAt('1.2'));

      // An empty list removes them.
      await writer.upsertCourse(runs.csv, course('W-REPLACE', { ects: 6, competences: [] }), {});
      expect(await storedCompetences(tdb.db, id)).toEqual([]);
    });

    it('never reads, deletes or writes the links of a disabled framework', async () => {
      const id = (await writer.upsertCourse(runs.csv, course('W-DISABLED'), {})).entityId;
      await tagCourse(tdb.db, id, ['1.1'], 'offcomp');
      await writer.upsertCourse(
        runs.csv,
        course('W-DISABLED', { competences: ['testcomp:2.2'] }),
        {},
      );
      expect(await storedCompetences(tdb.db, id)).toEqual(['offcomp:1.1', 'testcomp:2.2']);
      await writer.upsertCourse(runs.csv, course('W-DISABLED', { competences: [] }), {});
      expect(await storedCompetences(tdb.db, id)).toEqual(['offcomp:1.1']);
    });

    it('keeps an obsolete term the course has, lets it go, and refuses it on another course', async () => {
      const id = (await writer.upsertCourse(runs.csv, course('W-OBS', { competences: [] }), {}))
        .entityId;
      await tagCourse(tdb.db, id, ['2.9']);
      const again = await writer.upsertCourse(
        runs.csv,
        course('W-OBS', { competences: ['testcomp:2.9', 'testcomp:1.1'] }),
        {},
      );
      expect(again.outcome).toBe('updated');
      expect(await storedCompetences(tdb.db, id)).toEqual(['testcomp:1.1', 'testcomp:2.9']);
      await writer.upsertCourse(runs.csv, course('W-OBS', { competences: ['testcomp:1.1'] }), {});
      expect(await storedCompetences(tdb.db, id)).toEqual(['testcomp:1.1']);
      // Gone from the course: it cannot be added again.
      const errors = await rejection(
        writer.upsertCourse(runs.csv, course('W-OBS', { competences: ['testcomp:2.9'] }), {}),
      );
      expect(errors[0]).toMatchObject({ code: 'oecp.content.obsolete_competence' });
    });

    it('rolls the tags back with the rest of a bound transaction', async () => {
      await expect(
        writer.transaction(async (w) => {
          await w.upsertCourse(runs.csv, course('W-TX', { competences: ['testcomp:1.1'] }), {});
          await w.upsertCourse(runs.csv, course('W-TX2', { competences: ['testcomp:9.9'] }), {});
        }),
      ).rejects.toBeInstanceOf(CanonicalContentRejected);
      expect(
        await tdb.db.selectFrom('courses').select('id').where('ext_id', 'like', 'W-TX%').execute(),
      ).toHaveLength(0);
    });
  });

  describe('content hash and publish rule', () => {
    it('leaves the hash of a course without competences as it was', async () => {
      const plain = course('H-PLAIN');
      expect('competences' in plain).toBe(false);
      const res = await writer.upsertCourse(runs.oeapi, plain, {});
      expect(res.contentHash.equals(jcsSha256(plain))).toBe(true);
      const row = await tdb.db
        .selectFrom('courses')
        .select('content_hash')
        .where('id', '=', res.entityId)
        .executeTakeFirstOrThrow();
      expect(row.content_hash?.equals(jcsSha256(plain))).toBe(true);
      // Unchanged on the next harvest.
      expect((await writer.upsertCourse(runs.oeapi, plain, {})).outcome).toBe('unchanged');
    });

    it('does not let tags change the Handbook completeness', async () => {
      const bare = (await writer.upsertCourse(runs.csv, course('H-BARE'), {})).entityId;
      const tagged = (
        await writer.upsertCourse(
          runs.csv,
          course('H-TAGGED', { competences: ['testcomp:1.1', 'testcomp:2.2'] }),
          {},
        )
      ).entityId;
      const completeness = await loadCompleteness(tdb.db, [bare, tagged]);
      expect(completeness.get(tagged)).toEqual(completeness.get(bare));
    });
  });

  describe('overrides (OEAPI organization)', () => {
    const set = (refs: string[]) => ({ set: { competences: refs }, clear: [], texts: {} });

    it('sets an override that survives the next harvest, and clearing it removes the tags', async () => {
      const harvest = course('O-1', { source_ref: 'c-1', status: 'published' });
      const id = (await writer.upsertCourse(runs.oeapi, harvest, {})).entityId;
      expect(await storedCompetences(tdb.db, id)).toEqual([]);

      const manual = { ...runs.oeapi, channel: 'form' as const, actor: 'admin-sub' };
      const outcome = await writer.applyCourseOverrides(
        manual,
        id,
        set(['testcomp:1.1', 'testcomp:2.2']),
        {},
      );
      expect(outcome.changed).toContain('competences');
      expect(await storedCompetences(tdb.db, id)).toEqual(['testcomp:1.1', 'testcomp:2.2']);
      const row = await tdb.db
        .selectFrom('courses')
        .select(['overrides', 'content_hash'])
        .where('id', '=', id)
        .executeTakeFirstOrThrow();
      expect(row.overrides['competences']).toMatchObject({
        value: ['testcomp:1.1', 'testcomp:2.2'],
        by: 'admin-sub',
      });
      expect(row.content_hash?.equals(jcsSha256(harvest))).toBe(true);

      // The source changes (not the tags: OEAPI never sends them): the override stays.
      await writer.upsertCourse(runs.oeapi, { ...harvest, ects: 9 }, {});
      expect(await storedCompetences(tdb.db, id)).toEqual(['testcomp:1.1', 'testcomp:2.2']);
      // Unchanged source: nothing to rewrite.
      expect((await writer.upsertCourse(runs.oeapi, { ...harvest, ects: 9 }, {})).outcome).toBe(
        'unchanged',
      );

      // Replacing the override keeps the link that stays.
      await writer.applyCourseOverrides(manual, id, set(['testcomp:2.2']), {});
      expect(await storedCompetences(tdb.db, id)).toEqual(['testcomp:2.2']);

      // The source has no value: clearing removes the tags of enabled frameworks.
      const cleared = await writer.applyCourseOverrides(
        manual,
        id,
        { set: {}, clear: ['competences'], texts: {} },
        {},
      );
      expect(cleared.changed).toContain('competences');
      expect(await storedCompetences(tdb.db, id)).toEqual([]);
    });

    it('clearing the override removes the tags the course had before it was set', async () => {
      const harvest = course('O-PRE', { source_ref: 'c-pre', status: 'published' });
      const id = (await writer.upsertCourse(runs.oeapi, harvest, {})).entityId;
      // Tags written while the organization used another channel.
      await tagCourse(tdb.db, id, ['1.2']);
      await tagCourse(tdb.db, id, ['1.1'], 'offcomp');
      const manual = { ...runs.oeapi, channel: 'form' as const, actor: 'admin-sub' };

      await writer.applyCourseOverrides(manual, id, set(['testcomp:2.2']), {});
      expect(await storedCompetences(tdb.db, id)).toEqual(['offcomp:1.1', 'testcomp:2.2']);

      const cleared = await writer.applyCourseOverrides(
        manual,
        id,
        { set: {}, clear: ['competences'], texts: {} },
        {},
      );
      expect(cleared.changed).toContain('competences');
      // The source channel never carries competences: nothing of an enabled framework
      // remains, and the disabled framework is untouched.
      expect(await storedCompetences(tdb.db, id)).toEqual(['offcomp:1.1']);
    });

    it('applies a stored override leniently: a framework disabled since does not fail the harvest', async () => {
      const harvest = course('O-2', { source_ref: 'c-2', status: 'published' });
      const id = (await writer.upsertCourse(runs.oeapi, harvest, {})).entityId;
      const manual = { ...runs.oeapi, channel: 'form' as const, actor: 'admin-sub' };
      await writer.applyCourseOverrides(manual, id, set(['testcomp:1.1', 'testcomp:1.2']), {});
      await tagCourse(tdb.db, id, ['2.2'], 'offcomp');

      await setFramework('testcomp', false);
      try {
        const res = await writer.upsertCourse(runs.oeapi, { ...harvest, ects: 8 }, {});
        expect(res.outcome).toBe('updated');
        // Disabled: neither touched nor shown; the other framework's tag stays.
        expect(await storedCompetences(tdb.db, id)).toEqual([
          'offcomp:2.2',
          'testcomp:1.1',
          'testcomp:1.2',
        ]);
      } finally {
        await setFramework('testcomp', true);
      }
    });

    it('skips references of a stored override whose term no longer exists', async () => {
      const harvest = course('O-3', { source_ref: 'c-3', status: 'published' });
      const id = (await writer.upsertCourse(runs.oeapi, harvest, {})).entityId;
      await tdb.db
        .updateTable('courses')
        .set({
          overrides: {
            competences: {
              value: ['testcomp:1.1', 'testcomp:7.7', 'gone:1'],
              by: 'admin-sub',
              at: T0.toISOString(),
              source: null,
            },
          },
        })
        .where('id', '=', id)
        .execute();
      const res = await writer.upsertCourse(runs.oeapi, { ...harvest, ects: 8 }, {});
      expect(res.outcome).toBe('updated');
      expect(await storedCompetences(tdb.db, id)).toEqual(['testcomp:1.1']);
    });
  });
});
