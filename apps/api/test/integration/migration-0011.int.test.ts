// SPDX-License-Identifier: EUPL-1.2
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCompetenceFramework, tagCourse } from '../support/competence-fixture.js';
import {
  createTestDatabase,
  describeWithDatabase,
  migrate,
  ORG,
  type TestDatabase,
} from '../support/test-database.js';

const COURSE = '0f000000-0000-4000-8000-000000000001';

describe.runIf(describeWithDatabase === 'run')('migration 0011_competence_frameworks', () => {
  let tdb: TestDatabase;
  let ids: Record<string, string>;

  const run = (text: string) => sql.raw(text).execute(tdb.db);
  const framework = (key: string) =>
    `INSERT INTO competence_frameworks (key, version, title, source_url, licence, attribution)
     VALUES ('${key}', '1', '{"en":"T"}', 'https://example.org', 'CC-BY-4.0',
             '{"text":{"en":"A"}}')`;
  const term = (code: string, extra: Record<string, string> = {}) => {
    const v = {
      framework_key: `'testcomp'`,
      code: `'${code}'`,
      kind: `'competence'`,
      assignable: 'true',
      label: `'{"en":"L"}'`,
      since_version: `'1.0'`,
      ...extra,
    };
    return `INSERT INTO competence_terms (${Object.keys(v).join(', ')}) VALUES (${Object.values(v).join(', ')})`;
  };

  beforeAll(async () => {
    tdb = await createTestDatabase({ migrations: 11 });
    ids = await seedCompetenceFramework(tdb.db);
    await tdb.db.transaction().execute(async (trx) => {
      await trx
        .insertInto('courses')
        .values({
          id: COURSE,
          organization_id: ORG.urv,
          ext_id: 'mig-0011',
          source_channel: 'form',
          status: 'published',
          ects: 5,
          level: 'master',
          levels: ['master'],
        })
        .execute();
      await trx
        .insertInto('course_texts')
        .values({ course_id: COURSE, lang: 'en', title: 'Course' })
        .execute();
    });
    await tagCourse(tdb.db, COURSE, ['1.1', '2.9']);
  }, 60_000);

  afterAll(async () => {
    await tdb?.drop();
  });

  it('refuses a disabled framework that is filterable or shown as tag', async () => {
    await expect(
      run(`UPDATE competence_frameworks SET enabled = false, filterable = true`),
    ).rejects.toThrow(/competence_frameworks_switches_check/);
    await expect(
      run(`UPDATE competence_frameworks SET enabled = false, show_as_tag = true`),
    ).rejects.toThrow(/competence_frameworks_switches_check/);
    await run(
      `UPDATE competence_frameworks SET enabled = false, filterable = false, show_as_tag = false`,
    );
    await run(`UPDATE competence_frameworks SET enabled = true`);
  });

  it('refuses a malformed key, title, source URL, licence and attribution', async () => {
    const insert = (patch: Record<string, string>) => {
      const v = {
        key: `'okkey'`,
        version: `'1'`,
        title: `'{"en":"T"}'`,
        source_url: `'https://example.org'`,
        licence: `'CC-BY-4.0'`,
        attribution: `'{"text":{"en":"A"}}'`,
        ...patch,
      };
      return run(
        `INSERT INTO competence_frameworks (${Object.keys(v).join(', ')}) VALUES (${Object.values(v).join(', ')})`,
      );
    };
    await expect(insert({ key: `'Bad Key'` })).rejects.toThrow(/check constraint/);
    await expect(insert({ title: `'{"de":"T"}'` })).rejects.toThrow(/check constraint/);
    await expect(insert({ source_url: `'http://example.org'` })).rejects.toThrow(
      /check constraint/,
    );
    await expect(insert({ licence: `'not spdx'` })).rejects.toThrow(/check constraint/);
    await expect(insert({ attribution: `'{}'` })).rejects.toThrow(/check constraint/);
    await expect(insert({ attribution: `'{"text":{"de":"A"}}'` })).rejects.toThrow(
      /check constraint/,
    );
    await expect(insert({})).resolves.toBeDefined();
    await run(`DELETE FROM competence_frameworks WHERE key = 'okkey'`);
  });

  it('keeps obsolete_since_version and status in step', async () => {
    await expect(
      run(`UPDATE competence_terms SET status = 'obsolete' WHERE id = '${ids['1.2']}'`),
    ).rejects.toThrow(/competence_terms_obsolete_check/);
    await expect(
      run(`UPDATE competence_terms SET obsolete_since_version = '1.0' WHERE id = '${ids['1.2']}'`),
    ).rejects.toThrow(/competence_terms_obsolete_check/);
  });

  it('refuses a second term with the same code in a framework, and the same URI anywhere', async () => {
    await expect(run(term('1.1'))).rejects.toThrow(/competence_terms_framework_code/);
    await run(framework('second'));
    await run(term('1.1', { framework_key: `'second'` }));
    await expect(
      run(term('u1', { framework_key: `'second'`, uri: `'https://example.org/testcomp/2.1'` })),
    ).rejects.toThrow(/competence_terms_uri/);
  });

  it.each([
    ['kind', { kind: `'unknown'` }],
    ['status', { status: `'archived'` }],
    ['code with a colon', { code: `'a:b'` }],
    ['code with a pipe', { code: `'a|b'` }],
    ['label without en', { label: `'{"de":"L"}'` }],
    ['URI that is not http(s)', { uri: `'ftp://x.org/a'` }],
  ])('refuses a term with a bad %s', async (_name, patch) => {
    await expect(run(term('zz', patch))).rejects.toThrow(/check constraint/);
  });

  it('refuses deleting a term that a course uses, and a term linked to itself', async () => {
    await expect(run(`DELETE FROM competence_terms WHERE id = '${ids['1.1']}'`)).rejects.toThrow(
      /foreign key/,
    );
    await expect(
      run(
        `INSERT INTO competence_term_broader (term_id, broader_id) VALUES ('${ids['1.1']}', '${ids['1.1']}')`,
      ),
    ).rejects.toThrow(/competence_term_broader_check/);
  });

  it('removes the tags of a course that is deleted', async () => {
    await run(`DELETE FROM courses WHERE id = '${COURSE}'`);
    const { rows } = await sql<{ n: string }>`SELECT count(*) AS n FROM course_competences`.execute(
      tdb.db,
    );
    expect(Number(rows[0]!.n)).toBe(0);
  });

  it('migrates down, dropping the tables and the competences override, and up again', async () => {
    const other = '0f000000-0000-4000-8000-000000000002';
    await tdb.db.transaction().execute(async (trx) => {
      await trx
        .insertInto('courses')
        .values({
          id: other,
          organization_id: ORG.urv,
          ext_id: 'mig-0011-b',
          source_channel: 'oeapi',
          status: 'draft',
          ects: 5,
          level: 'master',
          levels: ['master'],
        })
        .execute();
    });
    await sql`UPDATE courses SET overrides = ${JSON.stringify({ competences: ['testcomp:1.1'], ects: 6 })}::jsonb
      WHERE id = ${other}`.execute(tdb.db);
    await migrate(tdb.url, 'down', 1);
    const tables = await sql<{ n: string }>`SELECT count(*) AS n FROM information_schema.tables
      WHERE table_name IN ('competence_frameworks', 'competence_terms',
                           'competence_term_broader', 'course_competences')`.execute(tdb.db);
    expect(Number(tables.rows[0]!.n)).toBe(0);
    const row = await sql<{
      overrides: unknown;
    }>`SELECT overrides FROM courses WHERE id = ${other}`.execute(tdb.db);
    expect(row.rows[0]!.overrides).toEqual({ ects: 6 });
    await migrate(tdb.url, 'up', 1);
    const again = await sql<{ n: string }>`SELECT count(*) AS n FROM competence_frameworks`.execute(
      tdb.db,
    );
    expect(Number(again.rows[0]!.n)).toBe(0);
  });
});
