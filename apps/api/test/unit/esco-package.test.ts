// SPDX-License-Identifier: EUPL-1.2
// Reads test/fixtures/esco: an extract of the official ESCO v1.2.0 package (13 concepts
// and the groups above them, English and Spanish), in its own file layout.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EscoCollection } from '@oecp/schemas';
import { afterEach, describe, expect, it } from 'vitest';
import { readEscoPackage } from '../../src/cli/import-esco.js';
import { EscoPackageError } from '../../src/competences/esco-package.js';

const FIXTURE = fileURLToPath(new URL('../fixtures/esco/', import.meta.url));
const HASKELL = '000f1d3d-220f-4789-9c0a-cc742521fb02';
const PROGRAMMING = '21d2f96d-35f7-4e3f-9745-c533d2dd6e97';
const ICT_SAFETY = '426ceaba-6867-481c-bb6b-aee3933da7d2';

const read = (collections: EscoCollection[], languages = ['en'], dir = FIXTURE) =>
  readEscoPackage({ dir, escoVersion: '1.2.0', collections, languages });

describe('ESCO package', () => {
  let copy: string | undefined;
  /** The fixture in a folder of its own, to break one file of it. */
  function edited(name: string, change: (text: string) => string): string {
    copy = mkdtempSync(join(tmpdir(), 'oecp-esco-'));
    cpSync(FIXTURE, copy, { recursive: true });
    const path = join(copy, name);
    writeFileSync(path, change(readFileSync(path, 'utf8')));
    return copy;
  }
  afterEach(() => {
    if (copy) rmSync(copy, { recursive: true, force: true });
    copy = undefined;
  });

  it('loads the concepts of a collection with the groups above them, groups first', async () => {
    const { file, counts } = await read(['digital']);
    expect(counts).toMatchObject({ concepts: 6, collections: { digital: 6 } });
    expect(file.framework).toMatchObject({
      key: 'esco',
      version: '1.2.0',
      licence: 'LicenseRef-EC-reuse',
      attribution: {
        text: { en: 'This service uses the ESCO classification of the European Commission.' },
      },
    });
    expect(file.framework.attribution.changes!.en).toContain('collections: digital');
    expect(file.scope).toEqual({ collections: ['digital'], languages: ['en'] });
    const kinds = file.terms.map((t) => t.kind);
    expect(kinds.lastIndexOf('group')).toBe(counts.groups - 1);
    expect(file.terms).toHaveLength(counts.concepts + counts.groups);
    const groups = file.terms.filter((t) => t.kind === 'group');
    expect(groups.every((g) => !g.assignable)).toBe(true);
    expect(groups.map((g) => g.code)).toEqual([...groups.map((g) => g.code)].sort());
    // "work in teams" and "manage waste" are not digital, so neither are their groups there.
    expect(groups.map((g) => g.code)).not.toContain('T4.3');
    expect(groups.map((g) => g.code)).not.toContain('S6.13.0');
    expect(groups.find((g) => g.code === '0613')).toMatchObject({
      parents: ['061'],
      uri: 'http://data.europa.eu/esco/isced-f/0613',
    });
  });

  it('keeps every broader term inside the collections and drops the others', async () => {
    const { file, counts } = await read(['digital']);
    const byCode = new Map(file.terms.map((t) => [t.code, t]));
    expect(byCode.get(HASKELL)).toMatchObject({
      kind: 'knowledge',
      assignable: true,
      uri: `http://data.europa.eu/esco/skill/${HASKELL}`,
    });
    expect([...byCode.get(HASKELL)!.parents].sort()).toEqual(['0613', PROGRAMMING]);
    // "digital content creation" belongs to the collection digcomp only.
    expect(byCode.get(PROGRAMMING)!.parents).toEqual(['0613']);
    expect(counts.droppedBroader).toBeGreaterThan(0);
    const all = await read(['all']);
    expect(all.counts).toMatchObject({ concepts: 13, groups: 30, droppedBroader: 0 });
    expect(all.file.framework.attribution.changes!.en).toContain('without changes');
  });

  it('counts a concept once in each of its collections, and loads it once', async () => {
    const { file, counts } = await read(['green', 'digital']);
    expect(counts.collections).toEqual({ green: 5, digital: 6 });
    expect(counts.concepts).toBe(9);
    expect(file.scope!.collections).toEqual(['digital', 'green']);
  });

  it('takes a concept that a file repeats once, in every language (as v1.2.1 does)', async () => {
    // A repeated row is the whole record again, with a later date.
    const repeat = (text: string) => {
      const start = text.indexOf(
        `KnowledgeSkillCompetence,http://data.europa.eu/esco/skill/${HASKELL}`,
      );
      const end = text.indexOf('\nKnowledgeSkillCompetence,', start) + 1;
      return `${text.trimEnd()}\n${text.slice(start, end)}`;
    };
    const dir = edited('en/skills_en.csv', repeat);
    const es = join(dir, 'es/skills_es.csv');
    writeFileSync(es, repeat(readFileSync(es, 'utf8')));
    expect(await read(['digital'], ['en', 'es'], dir)).toEqual(
      await read(['digital'], ['en', 'es']),
    );
  });

  it('takes the concepts without a type (areas of DigComp) as areas, not assignable', async () => {
    const { file } = await read(['digcomp']);
    expect(file.terms.find((t) => t.code === ICT_SAFETY)).toMatchObject({
      kind: 'area',
      assignable: false,
    });
  });

  it('adds the names, other names and descriptions of each language', async () => {
    const { file } = await read(['digital'], ['en', 'es']);
    expect(file.scope!.languages).toEqual(['en', 'es']);
    const term = file.terms.find((t) => t.code === PROGRAMMING)!;
    expect(term.label).toEqual({ en: 'computer programming', es: 'programación informática' });
    expect(term.description!['es']).toBeTruthy();
    expect(term.alt_labels!['en']!.length).toBeGreaterThan(10);
    expect(term.alt_labels!['en']).not.toContain('computer programming');
    expect(term.alt_labels!['en']!.every((n) => n === n.trim() && !n.includes('\n'))).toBe(true);
  });

  it('says which file is missing', async () => {
    await expect(read(['digital'], ['en', 'fr'])).rejects.toThrow(/skills_fr\.csv is not there/);
    await expect(read(['digital'], ['en'], '/nonexistent')).rejects.toThrow(EscoPackageError);
  });

  it('refuses a collection without concepts', async () => {
    await expect(read(['language'])).rejects.toThrow(/belongs to the collection language/);
  });

  it('refuses a file whose columns are not the expected ones', async () => {
    const dir = edited('en/skills_en.csv', (t) => t.replace('inScheme', 'schemes'));
    await expect(read(['digital'], ['en'], dir)).rejects.toThrow(/has no column inScheme/);
  });

  it('refuses two copies of the same file, and packages of different content', async () => {
    const twice = edited('en/skills_en.csv', (t) => t);
    cpSync(join(twice, 'en/skills_en.csv'), join(twice, 'skills_en.csv'));
    await expect(read(['digital'], ['en'], twice)).rejects.toThrow(/is there twice/);
    rmSync(twice, { recursive: true, force: true });
    const other = edited('es/skills_es.csv', (t) =>
      t.replaceAll(HASKELL, HASKELL.replace('0', '1')),
    );
    await expect(read(['digital'], ['en', 'es'], other)).rejects.toThrow(/same ESCO version/);
  });
});
