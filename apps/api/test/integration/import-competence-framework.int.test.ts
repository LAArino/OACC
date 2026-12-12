// SPDX-License-Identifier: EUPL-1.2
// `oecp import-competence-framework` (ADR-0019) against PostgreSQL.
import 'reflect-metadata';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ImportCompetenceFrameworkCommand } from '../../src/cli/import-competence-framework.js';
import { type CliOutput, EXIT, type ExitCode } from '../../src/cli/program.js';
import { tagCourse } from '../support/competence-fixture.js';
import {
  createTestDatabase,
  describeWithDatabase,
  ORG,
  type TestDatabase,
} from '../support/test-database.js';

type T = Record<string, unknown> & { code: string };
const area = (code: string, extra: Record<string, unknown> = {}): T => ({
  code,
  kind: 'area',
  label: { en: `Area ${code}` },
  ...extra,
});
const comp = (code: string, parent: string, extra: Record<string, unknown> = {}): T => ({
  code,
  parent,
  kind: 'competence',
  label: { en: `Competence ${code}` },
  ...extra,
});

const V1 = (): T[] => [
  area('1'),
  comp('1.1', '1'),
  comp('1.2', '1'),
  area('2'),
  comp('2.1', '2', { uri: 'https://example.org/fw/2.1' }),
];

describe.runIf(describeWithDatabase === 'run')(
  'oecp import-competence-framework (PostgreSQL)',
  () => {
    let tdb: TestDatabase;
    let dir: string;
    let command: ImportCompetenceFrameworkCommand;
    let n = 0;

    function write(version: string, terms: T[], key = 'fw', header: Record<string, unknown> = {}) {
      const path = join(dir, `f${++n}.json`);
      writeFileSync(
        path,
        JSON.stringify({
          framework: {
            key,
            version,
            title: { en: `Framework ${key}` },
            source_url: 'https://example.org/fw',
            licence: 'CC-BY-4.0',
            attribution: { text: { en: 'Framework, Example' } },
            ...header,
          },
          terms,
        }),
      );
      return path;
    }

    async function run(
      file: string,
      options: { dryRun?: boolean; confirmObsolete?: boolean } = {},
    ): Promise<{ code: ExitCode; out: string; err: string }> {
      const out: string[] = [];
      const err: string[] = [];
      const output: CliOutput = {
        writeOut: (t) => void out.push(t),
        writeErr: (t) => void err.push(t),
      };
      const code = await command.run(
        {
          file,
          dryRun: options.dryRun ?? false,
          confirmObsolete: options.confirmObsolete ?? false,
        },
        output,
      );
      return { code, out: out.join(''), err: err.join('') };
    }

    const framework = (key = 'fw') =>
      tdb.db
        .selectFrom('competence_frameworks')
        .selectAll()
        .where('key', '=', key)
        .executeTakeFirst();
    const terms = async (key = 'fw') =>
      Object.fromEntries(
        (
          await tdb.db
            .selectFrom('competence_terms')
            .selectAll()
            .where('framework_key', '=', key)
            .execute()
        ).map((t) => [t.code, t]),
      );
    const audit = () =>
      tdb.db
        .selectFrom('audit_log')
        .selectAll()
        .where('entity_type', '=', 'competence_framework')
        .orderBy('id')
        .execute();
    async function course(extId: string) {
      return tdb.db.transaction().execute(async (trx) => {
        const { id } = await trx
          .insertInto('courses')
          .values({
            organization_id: ORG.urv,
            ext_id: extId,
            source_channel: 'form',
            status: 'published',
            ects: 5,
            level: 'master',
            levels: ['master'],
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await trx
          .insertInto('course_texts')
          .values({ course_id: id, lang: 'en', title: `Course ${extId}` })
          .execute();
        return id;
      });
    }

    beforeAll(async () => {
      tdb = await createTestDatabase();
      dir = mkdtempSync(join(tmpdir(), 'oecp-frameworks-'));
      command = new ImportCompetenceFrameworkCommand(tdb.db);
    }, 60_000);

    afterAll(async () => {
      await tdb?.drop();
      if (dir) rmSync(dir, { recursive: true, force: true });
    });

    beforeEach(async () => {
      await tdb.db.deleteFrom('course_competences').execute();
      await tdb.db.deleteFrom('competence_term_broader').execute();
      await tdb.db.deleteFrom('competence_terms').execute();
      await tdb.db.deleteFrom('competence_frameworks').execute();
      await tdb.db
        .deleteFrom('audit_log')
        .where('entity_type', '=', 'competence_framework')
        .execute();
    });

    it('imports a framework for the first time with every switch off', async () => {
      const r = await run(write('1.0', V1()));
      expect(r).toMatchObject({ code: EXIT.OK, err: '' });
      expect(r.out).toContain('created 5, updated 0, unchanged 0, obsoleted 0, reactivated 0');
      expect(await framework()).toMatchObject({
        version: '1.0',
        enabled: false,
        filterable: false,
        show_as_tag: false,
        sort_order: 0,
        title: { en: 'Framework fw' },
      });
      const t = await terms();
      expect(Object.keys(t).sort()).toEqual(['1', '1.1', '1.2', '2', '2.1']);
      expect(t['1.1']).toMatchObject({
        status: 'active',
        since_version: '1.0',
        obsolete_since_version: null,
        assignable: true,
        sort_order: 1,
        ancestor_ids: [t['1']!.id],
      });
      expect(t['1']).toMatchObject({ assignable: false, ancestor_ids: [] });
      expect(t['2.1']!.uri).toBe('https://example.org/fw/2.1');
      const edges = await tdb.db.selectFrom('competence_term_broader').selectAll().execute();
      expect(edges).toHaveLength(3);
      expect((await framework())!.last_import_report).toMatchObject({
        created: 5,
        previous_version: null,
      });
    });

    it('records the ancestors of a three-level hierarchy', async () => {
      await run(
        write('1.0', [
          area('a'),
          { code: 'b', parent: 'a', kind: 'group', label: { en: 'B' } },
          comp('c', 'b'),
          { code: 'd', parents: ['b', 'a'], kind: 'skill', label: { en: 'D' } },
        ]),
      );
      const t = await terms();
      expect(t['c']!.ancestor_ids.sort()).toEqual([t['a']!.id, t['b']!.id].sort());
      expect(t['d']!.ancestor_ids.sort()).toEqual([t['a']!.id, t['b']!.id].sort());
      expect(t['b']!.ancestor_ids).toEqual([t['a']!.id]);
    });

    it('stores each ancestor once when a term reaches it by two paths', async () => {
      await run(
        write('1.0', [
          area('top'),
          { code: 'l', parent: 'top', kind: 'group', label: { en: 'L' } },
          { code: 'r', parent: 'top', kind: 'group', label: { en: 'R' } },
          { code: 'x', parents: ['l', 'r'], kind: 'skill', label: { en: 'X' } },
        ]),
      );
      const t = await terms();
      expect(t['x']!.ancestor_ids).toHaveLength(3);
      expect(new Set(t['x']!.ancestor_ids)).toEqual(
        new Set([t['l']!.id, t['r']!.id, t['top']!.id]),
      );
    });

    it('is idempotent, refreshing only imported_at, the report and the audit row', async () => {
      const file = write('1.0', V1());
      await run(file);
      const before = await terms();
      const imported = (await framework())!.imported_at;
      await new Promise((resolve) => setTimeout(resolve, 20));
      const r = await run(file);
      expect(r.out).toContain('created 0, updated 0, unchanged 5, obsoleted 0, reactivated 0');
      const after = await terms();
      for (const code of Object.keys(before)) {
        expect(after[code]).toEqual(before[code]);
      }
      expect((await framework())!.imported_at.getTime()).toBeGreaterThan(imported.getTime());
      expect(await audit()).toHaveLength(2);
    });

    it('imports a new version that adds, retires and drops terms', async () => {
      await run(write('1.0', V1()));
      const r = await run(
        write('1.1', [
          area('1'),
          comp('1.1', '1', { replaced_by: ['1.3'] }),
          comp('1.3', '1'),
          area('2'),
          comp('2.1', '2', { uri: 'https://example.org/fw/2.1' }),
        ]),
      );
      expect(r.code).toBe(EXIT.OK);
      expect(r.out).toContain('created 1');
      expect(r.out).toContain('obsoleted 2');
      expect(r.out).toContain('replaced by 1.3');
      const t = await terms();
      expect(t['1.3']).toMatchObject({ status: 'active', since_version: '1.1' });
      expect(t['1.1']).toMatchObject({
        status: 'obsolete',
        obsolete_since_version: '1.1',
        replaced_by: ['1.3'],
      });
      expect(t['1.2']).toMatchObject({
        status: 'obsolete',
        obsolete_since_version: '1.1',
        replaced_by: [],
      });
      // Dropped terms keep their edges and ancestors.
      expect(t['1.2']!.ancestor_ids).toEqual([t['1']!.id]);
      const edge = await tdb.db
        .selectFrom('competence_term_broader')
        .select('broader_id')
        .where('term_id', '=', t['1.2']!.id)
        .execute();
      expect(edge).toEqual([{ broader_id: t['1']!.id }]);
      expect((await framework())!.version).toBe('1.1');
      expect((await framework())!.last_import_report).toMatchObject({
        previous_version: '1.0',
        obsoleted: [
          { code: '1.1', replaced_by: ['1.3'], courses: 0 },
          { code: '1.2', replaced_by: [], courses: 0 },
        ],
      });
    });

    it('refuses to obsolete a tagged term without --confirm-obsolete, and keeps the tag with it', async () => {
      await run(write('1.0', V1()));
      const c = await course('c1');
      await tagCourse(tdb.db, c, ['1.2'], 'fw');
      const v2 = write('1.1', [
        area('1'),
        comp('1.1', '1'),
        area('2'),
        comp('2.1', '2', { uri: 'https://example.org/fw/2.1' }),
      ]);

      const refused = await run(v2);
      expect(refused.code).toBe(EXIT.REFUSED);
      expect(refused.err).toContain('1.2');
      expect(refused.err).toContain('1 course');
      expect(refused.err).toContain('--confirm-obsolete');
      expect((await framework())!.version).toBe('1.0');
      expect((await terms())['1.2']!.status).toBe('active');
      expect(await audit()).toHaveLength(1);

      expect(refused.err).toContain('--dry-run');
      expect(refused.out).toBe('');

      const dry = await run(v2, { dryRun: true });
      expect(dry.code).toBe(EXIT.OK);
      expect(dry.out).toContain('obsoleted    1.2');
      expect(dry.out).toContain('no replacement named');
      expect(dry.out).toContain('urv c1');
      expect(dry.out).toContain(
        'notice: the real import will be refused unless --confirm-obsolete is given (1 term, 1 course tag)',
      );
      expect((await framework())!.version).toBe('1.0');
      expect(await audit()).toHaveLength(1);

      const dryConfirmed = await run(v2, { dryRun: true, confirmObsolete: true });
      expect(dryConfirmed.code).toBe(EXIT.OK);
      expect(dryConfirmed.out).toContain('obsoleted    1.2');
      expect(dryConfirmed.out).not.toContain('notice:');
      expect((await framework())!.version).toBe('1.0');

      const done = await run(v2, { confirmObsolete: true });
      expect(done.code).toBe(EXIT.OK);
      expect(done.out).toContain('in use       1.2');
      const t = await terms();
      expect(t['1.2']!.status).toBe('obsolete');
      const tags = await tdb.db.selectFrom('course_competences').select('term_id').execute();
      expect(tags).toEqual([{ term_id: t['1.2']!.id }]);
      expect((await framework())!.last_import_report).toMatchObject({
        obsoleted: [{ code: '1.2', courses: 1 }],
      });
    });

    it('refuses a structural change within the same version, accepts a label fix', async () => {
      await run(write('1.0', V1()));
      const added = await run(write('1.0', [...V1(), comp('2.2', '2')]));
      expect(added.code).toBe(EXIT.REFUSED);
      expect(added.err).toContain('2.2 is added');
      expect(await terms()).not.toHaveProperty('2.2');

      const moved = V1();
      moved[2] = comp('1.2', '2');
      expect((await run(write('1.0', moved))).code).toBe(EXIT.REFUSED);

      const fixed = V1();
      fixed[1] = comp('1.1', '1', {
        label: { en: 'Fixed label' },
        description: { en: 'Definition.' },
      });
      const ok = await run(write('1.0', fixed, 'fw', { title: { en: 'New title' } }));
      expect(ok).toMatchObject({ code: EXIT.OK });
      expect(ok.out).toContain('updated 1, unchanged 4');
      const t = await terms();
      expect(t['1.1']).toMatchObject({
        label: { en: 'Fixed label' },
        description: { en: 'Definition.' },
      });
      expect((await framework())!.title).toEqual({ en: 'New title' });
    });

    it('reactivates a term that comes back', async () => {
      await run(write('1.0', V1()));
      await run(
        write('1.1', [
          area('1'),
          comp('1.1', '1'),
          area('2'),
          comp('2.1', '2', { uri: 'https://example.org/fw/2.1' }),
        ]),
      );
      expect((await terms())['1.2']!.status).toBe('obsolete');
      const r = await run(write('1.2', V1()));
      expect(r.code).toBe(EXIT.OK);
      expect(r.out).toContain('reactivated 1');
      expect(r.out).toContain('reactivated  1.2');
      expect((await terms())['1.2']).toMatchObject({
        status: 'active',
        obsolete_since_version: null,
        replaced_by: [],
      });
    });

    it('refuses a URI that belongs to a term of another framework', async () => {
      await run(write('1.0', V1()));
      const r = await run(
        write('1.0', [area('9', { uri: 'https://example.org/fw/2.1' })], 'other'),
      );
      expect(r.code).toBe(EXIT.REFUSED);
      expect(r.err).toContain('fw:2.1');
      expect(await framework('other')).toBeUndefined();
    });

    it('lists at most ten tagged courses per obsoleted term, then "and N more"', async () => {
      await run(write('1.0', V1()));
      for (let i = 0; i < 12; i++) {
        await tagCourse(tdb.db, await course(`m${String(i).padStart(2, '0')}`), ['1.2'], 'fw');
      }
      const v2 = write('1.1', [
        area('1'),
        comp('1.1', '1'),
        area('2'),
        comp('2.1', '2', { uri: 'https://example.org/fw/2.1' }),
      ]);
      const dry = await run(v2, { dryRun: true });
      expect(dry.code).toBe(EXIT.OK);
      expect(dry.out).toContain('urv m00');
      expect(dry.out).toContain('urv m09');
      expect(dry.out).not.toContain('urv m10');
      expect(dry.out).toContain('and 2 more');
    });

    it('refuses a new term that takes the URI of a term the file drops', async () => {
      await run(write('1.0', V1()));
      const r = await run(
        write('1.1', [
          area('1'),
          comp('1.1', '1'),
          comp('1.2', '1'),
          area('2'),
          comp('2.9', '2', { uri: 'https://example.org/fw/2.1' }),
        ]),
        { confirmObsolete: true },
      );
      expect(r.code).toBe(EXIT.REFUSED);
      expect(r.err).toContain('2.9');
      expect(r.err).toContain('2.1');
      expect(r.err).toContain('https://example.org/fw/2.1');
      expect((await framework())!.version).toBe('1.0');
    });

    it('applies two terms that swap URIs in a new version', async () => {
      await run(
        write('1.0', [
          area('1'),
          comp('1.1', '1', { uri: 'https://example.org/a' }),
          comp('1.2', '1', { uri: 'https://example.org/b' }),
        ]),
      );
      const r = await run(
        write('1.1', [
          area('1'),
          comp('1.1', '1', { uri: 'https://example.org/b' }),
          comp('1.2', '1', { uri: 'https://example.org/a' }),
        ]),
      );
      expect(r.code).toBe(EXIT.OK);
      const t = await terms();
      expect(t['1.1']!.uri).toBe('https://example.org/b');
      expect(t['1.2']!.uri).toBe('https://example.org/a');
    });

    it('writes nothing on --dry-run', async () => {
      const file = write('1.0', V1());
      const first = await run(file, { dryRun: true });
      expect(first.code).toBe(EXIT.OK);
      expect(first.out).toContain('dry run: ');
      expect(first.out).toContain('created 5');
      expect(await framework()).toBeUndefined();
      expect(Object.keys(await terms())).toHaveLength(0);

      await run(file);
      const imported = (await framework())!.imported_at;
      const second = await run(write('1.1', [area('1')]), { dryRun: true });
      expect(second.code).toBe(EXIT.OK);
      expect((await framework())!).toMatchObject({ version: '1.0', imported_at: imported });
      expect(await audit()).toHaveLength(1);
    });

    it('keeps the switches and the order across imports', async () => {
      await run(write('1.0', V1()));
      await tdb.db
        .updateTable('competence_frameworks')
        .set({ enabled: true, filterable: true, show_as_tag: false, sort_order: 30 })
        .where('key', '=', 'fw')
        .execute();
      await run(write('1.1', [...V1(), comp('2.2', '2')]));
      expect(await framework()).toMatchObject({
        version: '1.1',
        enabled: true,
        filterable: true,
        show_as_tag: false,
        sort_order: 30,
      });
    });

    it('writes one audit row per real import', async () => {
      await run(write('1.0', V1()));
      await run(write('1.1', [...V1(), comp('2.2', '2')]));
      await run(write('1.2', V1()), { dryRun: true });
      const rows = await audit();
      expect(rows).toHaveLength(2);
      expect(rows[1]).toMatchObject({
        actor_sub: 'system:cli',
        action: 'competence_framework.import',
        entity_type: 'competence_framework',
        entity_id: null,
        changes: {
          key: 'fw',
          version: '1.1',
          previous_version: '1.0',
          dry_run: false,
          created: 1,
          updated: 0,
          unchanged: 5,
        },
      });
      expect(rows[0]!.changes).toMatchObject({ previous_version: null, created: 5 });
    });

    it('gives a second framework a sort_order 10 above the highest', async () => {
      await run(write('1.0', V1()));
      await tdb.db.updateTable('competence_frameworks').set({ sort_order: 5 }).execute();
      await run(write('1.0', [area('1')], 'second'));
      expect((await framework('second'))!.sort_order).toBe(15);
    });

    it('fails with exit 1 on an invalid or unreadable file', async () => {
      const bad = join(dir, 'bad.json');
      writeFileSync(bad, JSON.stringify({ framework: {}, terms: [] }));
      const r = await run(bad);
      expect(r.code).toBe(EXIT.FAILURE);
      expect(r.err).toContain('Invalid framework file');
      expect((await run(join(dir, 'missing.json'))).code).toBe(EXIT.FAILURE);
    });
  },
);
