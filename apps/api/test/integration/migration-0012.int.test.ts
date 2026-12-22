// SPDX-License-Identifier: EUPL-1.2
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCompetenceFramework } from '../support/competence-fixture.js';
import {
  createTestDatabase,
  describeWithDatabase,
  migrate,
  type TestDatabase,
} from '../support/test-database.js';

describe.runIf(describeWithDatabase === 'run')('migration 0012_competence_search', () => {
  let tdb: TestDatabase;
  const text = async (code: string) =>
    (
      await sql<{ search_text: string }>`SELECT search_text FROM competence_terms
        WHERE code = ${code}`.execute(tdb.db)
    ).rows[0]!.search_text;

  beforeAll(async () => {
    tdb = await createTestDatabase({ migrations: 11 });
    await seedCompetenceFramework(tdb.db);
    await migrate(tdb.url, 'up', 1);
  }, 60_000);

  afterAll(async () => {
    await tdb?.drop();
  });

  it('gives the terms already loaded their search text', async () => {
    expect(await text('1.1')).toBe('competence one-one');
  });

  it('keeps the search text in step with every name, folded, one per line', async () => {
    const label = JSON.stringify({ es: 'Gestión', en: 'Management' });
    const other = JSON.stringify({ es: ['Dirección'], en: ['Running', 'Lead'] });
    await sql`UPDATE competence_terms SET label = ${label}::jsonb, alt_labels = ${other}::jsonb
      WHERE code = '1.1'`.execute(tdb.db);
    expect(await text('1.1')).toBe('management\ngestion\nrunning\nlead\ndireccion');
  });

  it('refuses other names that are not an object', async () => {
    await expect(
      sql`UPDATE competence_terms SET alt_labels = '["x"]'::jsonb`.execute(tdb.db),
    ).rejects.toThrow(/non-object|alt_labels_check/);
  });

  it('migrates down and up again', async () => {
    await migrate(tdb.url, 'down', 1);
    const { rows } = await sql`SELECT column_name FROM information_schema.columns
      WHERE table_name = 'competence_terms' AND column_name IN ('alt_labels', 'search_text')`.execute(
      tdb.db,
    );
    expect(rows).toEqual([]);
    await migrate(tdb.url, 'up', 1);
    expect(await text('1.2')).toBe('competence one-two');
  });
});
