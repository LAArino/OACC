// SPDX-License-Identifier: EUPL-1.2
// The framework files of db/frameworks load with `oecp import-competence-framework`
// (ADR-0019) against PostgreSQL: the file schema is covered by the unit test of
// the files; this one covers the constraints of the tables.
import 'reflect-metadata';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ImportCompetenceFrameworkCommand } from '../../src/cli/import-competence-framework.js';
import { type CliOutput, EXIT, type ExitCode } from '../../src/cli/program.js';
import {
  createTestDatabase,
  describeWithDatabase,
  type TestDatabase,
} from '../support/test-database.js';

const DIR = fileURLToPath(new URL('../../db/frameworks/', import.meta.url));
const FILES = readdirSync(DIR)
  .filter((f) => f.endsWith('.json'))
  .sort();

/** Areas plus competences of each shipped file. */
const TERMS: Record<string, number> = {
  'digcomp.json': 26,
  'entrecomp.json': 18,
  'greencomp.json': 16,
  'lifecomp.json': 12,
  'researchcomp.json': 46,
  'rmcomp.json': 57,
};

describe.runIf(describeWithDatabase === 'run')('shipped framework files (PostgreSQL)', () => {
  let tdb: TestDatabase;
  let command: ImportCompetenceFrameworkCommand;

  async function run(
    name: string,
    dryRun = false,
  ): Promise<{ code: ExitCode; out: string; err: string }> {
    const out: string[] = [];
    const err: string[] = [];
    const output: CliOutput = {
      writeOut: (t) => void out.push(t),
      writeErr: (t) => void err.push(t),
    };
    const code = await command.run(
      { file: `${DIR}${name}`, dryRun, confirmObsolete: false },
      output,
    );
    return { code, out: out.join(''), err: err.join('') };
  }

  const stored = (key: string) =>
    tdb.db
      .selectFrom('competence_terms')
      .select(({ fn }) => fn.countAll<string>().as('n'))
      .where('framework_key', '=', key)
      .where('status', '=', 'active')
      .executeTakeFirstOrThrow();

  beforeAll(async () => {
    tdb = await createTestDatabase();
    command = new ImportCompetenceFrameworkCommand(tdb.db);
  }, 60_000);

  afterAll(async () => {
    await tdb?.drop();
  });

  it('covers every file of db/frameworks', () => {
    expect(FILES).toEqual(Object.keys(TERMS).sort());
  });

  it.each(FILES.map((f) => [f]))(
    '%s: the dry run writes nothing, the import creates every term, a second import changes none',
    async (name) => {
      const key = name.replace(/\.json$/, '');
      const count = TERMS[name];

      const trial = await run(name, true);
      expect(trial).toMatchObject({ code: EXIT.OK, err: '' });
      expect(trial.out).toContain(`dry run: competence framework ${key} `);
      expect(trial.out).toContain(`created ${count}, updated 0, unchanged 0, obsoleted 0`);
      expect(Number((await stored(key)).n)).toBe(0);

      const first = await run(name);
      expect(first).toMatchObject({ code: EXIT.OK, err: '' });
      expect(first.out).toContain(`created ${count}, updated 0, unchanged 0, obsoleted 0`);
      expect(Number((await stored(key)).n)).toBe(count);

      const again = await run(name);
      expect(again).toMatchObject({ code: EXIT.OK, err: '' });
      expect(again.out).toContain(`created 0, updated 0, unchanged ${count}, obsoleted 0`);

      const framework = await tdb.db
        .selectFrom('competence_frameworks')
        .select(['enabled', 'filterable', 'show_as_tag'])
        .where('key', '=', key)
        .executeTakeFirstOrThrow();
      expect(framework).toEqual({ enabled: false, filterable: false, show_as_tag: false });
    },
  );
});
