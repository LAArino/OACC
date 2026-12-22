// SPDX-License-Identifier: EUPL-1.2
// ESCO end to end over PostgreSQL (ADR-0019 phase 2): `import-esco` with the extract of
// test/fixtures/esco, then what the public API answers with it.
import 'reflect-metadata';
import { fileURLToPath } from 'node:url';
import type { INestApplication } from '@nestjs/common';
import {
  competenceSearchResponse,
  courseSearchResponse,
  type EscoCollection,
  referenceResponse,
} from '@oecp/schemas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ImportEscoCommand } from '../../src/cli/import-esco.js';
import { EXIT } from '../../src/cli/program.js';
import { COURSE, FIXTURE_NOW, insertCatalogueFixture } from '../support/catalogue-fixture.js';
import { seedCompetenceFramework, tagCourse } from '../support/competence-fixture.js';
import { createReadApiApp } from '../support/read-api-app.js';
import {
  createTestDatabase,
  describeWithDatabase,
  type TestDatabase,
} from '../support/test-database.js';

const FIXTURE = fileURLToPath(new URL('../fixtures/esco/', import.meta.url));
const HASKELL = '000f1d3d-220f-4789-9c0a-cc742521fb02';
const PROGRAMMING = '21d2f96d-35f7-4e3f-9745-c533d2dd6e97';
const TEAMS = '60c78287-22eb-4103-9c8c-28deaa460da0';
const WASTE = '73a9561d-112c-4d8a-9d5f-b2c11c5bbd5f';

describe.runIf(describeWithDatabase === 'run')('import-esco (PostgreSQL)', () => {
  let tdb: TestDatabase;
  let app: INestApplication;

  async function run(
    collections: EscoCollection[],
    options: { languages?: string[]; dryRun?: boolean; confirmObsolete?: boolean } = {},
  ) {
    let out = '';
    let err = '';
    const code = await new ImportEscoCommand(tdb.db).run(
      {
        dir: FIXTURE,
        escoVersion: '1.2.0',
        collections,
        languages: options.languages ?? ['en', 'es'],
        dryRun: options.dryRun ?? false,
        confirmObsolete: options.confirmObsolete ?? false,
      },
      { writeOut: (t) => void (out += t), writeErr: (t) => void (err += t) },
    );
    return { code, out, err };
  }
  const get = (path: string) => request(app.getHttpServer()).get(`/api/public/v1${path}`);
  const terms = async (query: string) =>
    competenceSearchResponse.parse((await get(`/competences?${query}`).expect(200)).body).items;
  const names = async (query: string) => (await terms(query)).map((t) => t.label.en);
  const courses = async (query: string) =>
    courseSearchResponse.parse((await get(`/courses?upcoming=false&${query}`).expect(200)).body);
  const statusOf = async (code: string) =>
    (
      await tdb.db
        .selectFrom('competence_terms')
        .select('status')
        .where('framework_key', '=', 'esco')
        .where('code', '=', code)
        .executeTakeFirst()
    )?.status;
  const setFramework = (patch: { enabled: boolean; filterable: boolean; show_as_tag: boolean }) =>
    tdb.db.updateTable('competence_frameworks').set(patch).where('key', '=', 'esco').execute();

  beforeAll(async () => {
    tdb = await createTestDatabase();
    await insertCatalogueFixture(tdb.db);
    app = await createReadApiApp(tdb.db, FIXTURE_NOW);
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await tdb?.drop();
  });

  it('writes nothing on a dry run, nor when the package cannot be read', async () => {
    const dry = await run(['digital'], { dryRun: true });
    expect(dry.code).toBe(EXIT.OK);
    expect(dry.out).toContain('6 concepts');
    const missing = await run(['digital'], { languages: ['en', 'fr'] });
    expect(missing).toMatchObject({ code: EXIT.FAILURE, out: '' });
    expect(missing.err).toContain('skills_fr.csv');
    expect(await tdb.db.selectFrom('competence_frameworks').select('key').execute()).toEqual([]);
  });

  it('loads a collection, disabled at first, and changes nothing the second time', async () => {
    expect((await run(['digital'])).code).toBe(EXIT.OK);
    const framework = await tdb.db
      .selectFrom('competence_frameworks')
      .selectAll()
      .where('key', '=', 'esco')
      .executeTakeFirstOrThrow();
    expect(framework).toMatchObject({
      version: '1.2.0',
      enabled: false,
      scope: { collections: ['digital'], languages: ['en', 'es'] },
    });
    const haskell = await tdb.db
      .selectFrom('competence_terms')
      .selectAll()
      .where('code', '=', HASKELL)
      .executeTakeFirstOrThrow();
    // The parent concept, and through both of them 0613, 061, 06 and K.
    expect(haskell.ancestor_ids).toHaveLength(5);
    expect(haskell.search_text.split('\n')).toEqual(['haskell', 'haskell', 'haskell techniques']);
    expect((await run(['digital'])).out).toContain('created 0, updated 0');
  });

  it('answers nothing while the framework is disabled', async () => {
    expect(await terms('q=haskell')).toEqual([]);
    expect(await terms(`ref=esco:${HASKELL}`)).toEqual([]);
  });

  it('widens the scope within the version; narrowing it asks when courses use a term', async () => {
    const wider = await run(['digital', 'green', 'transversal']);
    expect(wider.code).toBe(EXIT.OK);
    expect(await statusOf(TEAMS)).toBe('active');
    await setFramework({ enabled: true, filterable: true, show_as_tag: true });
    await tagCourse(tdb.db, COURSE.A, [HASKELL, TEAMS], 'esco');
    await tagCourse(tdb.db, COURSE.B, [PROGRAMMING], 'esco');
    const refused = await run(['digital', 'green']);
    expect(refused.code).toBe(EXIT.REFUSED);
    expect(refused.err).toContain('--confirm-obsolete');
    expect(await statusOf(TEAMS)).toBe('active');
  });

  it('is not listed in /reference, whatever its size', async () => {
    const body = referenceResponse.parse((await get('/reference').expect(200)).body);
    const esco = body.competence_frameworks.find((f) => f.key === 'esco')!;
    expect(esco.terms).toEqual([]);
    expect(esco.term_count).toBeGreaterThan(20);
    expect(esco.term_count).toBeLessThan(200);
  });

  describe('GET /competences', () => {
    it('finds terms by name, by another name and in any loaded language, without accents', async () => {
      expect((await names('q=computer%20prog'))[0]).toBe('computer programming');
      expect((await names('q=programacion&lang=es'))[0]).toBe('computer programming');
      expect(await names('q=haskell%20techniques')).toEqual(['Haskell']);
      expect(await names('q=TEAMS%20work')).toContain('work in teams');
    });

    it('ranks the whole name first, then the beginning of the name', async () => {
      const found = await names('q=protect');
      expect(found.length).toBeGreaterThan(2);
      expect(found[0]!.startsWith('protect')).toBe(true);
    });

    it('finds a mistyped name when nothing matches it as written', async () => {
      expect(await names('q=haskel')).toEqual(['Haskell']);
      expect(await names('q=progamming')).toContain('computer programming');
      expect(await names('q=zzzzzz')).toEqual([]);
    });

    it('takes LIKE wildcards literally', async () => {
      expect(await names('q=%25%25')).toEqual([]);
      expect(await names('q=__')).toEqual([]);
    });

    it('leaves out the groups on demand, and other frameworks', async () => {
      await seedCompetenceFramework(tdb.db);
      const all = await terms('q=information&limit=20');
      expect(all.some((t) => t.kind === 'group')).toBe(true);
      const assignable = await terms('q=information&limit=20&assignable=true');
      expect(assignable.every((t) => t.assignable)).toBe(true);
      expect((await terms('q=competence')).some((t) => t.framework === 'testcomp')).toBe(true);
      expect(
        (await terms('q=competence&framework=esco')).every((t) => t.framework === 'esco'),
      ).toBe(true);
      expect(await terms('q=retired')).toEqual([]);
    });

    it('resolves references in the order given, obsolete ones too', async () => {
      const found = await terms(
        `ref=esco:${TEAMS}&ref=testcomp:2.9&ref=esco:nothing&ref=esco:${HASKELL}&ref=esco:${TEAMS}`,
      );
      expect(found.map((t) => [t.framework, t.code, t.status])).toEqual([
        ['esco', TEAMS, 'active'],
        ['testcomp', '2.9', 'obsolete'],
        ['esco', HASKELL, 'active'],
      ]);
      expect(found[2]).toMatchObject({ label: { en: 'Haskell' }, kind: 'knowledge' });
    });

    it('refuses neither or both of q and ref, and a text of one character', async () => {
      for (const q of ['', 'q=a', `q=ab&ref=esco:${HASKELL}`, 'ref=esco', 'q=ab&limit=21']) {
        const res = await get(`/competences?${q}`).expect(400);
        expect(res.body.code ?? res.body.errors[0].code).toBeTruthy();
      }
    });
  });

  describe('catalogue', () => {
    it('filters by a concept, by a broader concept and by a group', async () => {
      const ids = async (code: string) =>
        (await courses(`competence=esco:${code}`)).items.map((i) => i.id).sort();
      expect(await ids(HASKELL)).toEqual([COURSE.A]);
      expect(await ids(PROGRAMMING)).toEqual([COURSE.A, COURSE.B].sort());
      expect(await ids('0613')).toEqual([COURSE.A, COURSE.B].sort());
      expect(await ids(WASTE)).toEqual([]);
    });

    it('gives as facet the assignable terms most used, and the selected group', async () => {
      const facet = (await courses('')).facets.competences['esco']!;
      expect(facet.map((f) => [f.label.en, f.count])).toEqual([
        ['computer programming', 2],
        ['Haskell', 1],
        ['work in teams', 1],
      ]);
      const selected = (await courses('competence=esco:0613')).facets.competences['esco']!;
      expect(selected).toHaveLength(4);
      expect(selected.find((f) => f.value === '0613')).toMatchObject({ count: 2 });
    });
  });

  it('retires what a smaller scope leaves out once confirmed, keeping the tags', async () => {
    const done = await run(['digital', 'green'], { confirmObsolete: true });
    expect(done.code).toBe(EXIT.OK);
    expect(await statusOf(TEAMS)).toBe('obsolete');
    const card = (await courses('')).items.find((i) => i.id === COURSE.A)!;
    expect(card.competences.find((c) => c.code === TEAMS)).toMatchObject({ status: 'obsolete' });
    expect(await terms('q=work%20in%20teams')).toEqual([]);
  });
});
