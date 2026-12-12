// SPDX-FileCopyrightText: 2026 Lluís Alfons Ariño
// SPDX-License-Identifier: EUPL-1.2
//
// Tests of digcomp.mjs (node:test, no dependencies):
//
//   node --test "tools/frameworks/**/*.test.mjs"
//
// The fixture has the layout of the official DigComp 3.0 JSON-LD with invented
// texts. The last test checks that the committed framework file is what the
// generator writes: its header matches the script and its terms are in order.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { DIGCOMP_FRAMEWORK, LayoutError, digcompFrameworkFile, digcompTerms } from './digcomp.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, 'digcomp.mjs');
const FIXTURE = join(HERE, 'fixtures', 'digcomp-sample.jsonld');
const COMMITTED = resolve(HERE, '..', '..', 'apps', 'api', 'db', 'frameworks', 'digcomp.json');

const sample = () => JSON.parse(readFileSync(FIXTURE, 'utf8'));

describe('digcompTerms', () => {
  it('lists each area followed by its competences, in numeric order', () => {
    const terms = digcompTerms(sample());
    assert.deepEqual(
      terms.map((t) => [t.code, t.kind, t.parent ?? null]),
      [
        ['1', 'area', null],
        ['1.2', 'competence', '1'],
        ['1.10', 'competence', '1'],
        ['2', 'area', null],
        ['2.1', 'competence', '2'],
      ],
    );
  });

  it('keeps names and descriptions, with white space normalized', () => {
    const terms = digcompTerms(sample());
    assert.deepEqual(terms[3], {
      code: '2',
      kind: 'area',
      label: { en: 'Second sample area' },
      description: {
        en: 'Invented text, in the layout of the official file. It has two sentences.',
      },
    });
    assert.equal(terms[4].label.en, 'Sample competence of the second area');
  });

  it('leaves levels, statements, learning outcomes and the glossary out', () => {
    assert.equal(digcompTerms(sample()).length, 5);
  });

  const broken = [
    ['no graph', (d) => delete d['@graph'], /no "@graph"/],
    ['an unexpected area id', (d) => (d['@graph'][0]['@id'] = 'Area/2'), /Unexpected "@id"/],
    ['a duplicate id', (d) => d['@graph'].push({ ...d['@graph'][1] }), /Duplicate "@id"/],
    ['a missing name', (d) => delete d['@graph'][2].name, /"name" is missing/],
    ['an empty description', (d) => (d['@graph'][2].description = ' '), /"description" is missing/],
    [
      'a competence of an unknown area',
      (d) =>
        Object.assign(d['@graph'][4], {
          '@id': 'Competence/3.1',
          competence_area_id: 'CompetenceArea/3',
        }),
      /unknown area 3/,
    ],
    [
      'a competence filed under another area',
      (d) => (d['@graph'][4].competence_area_id = 'CompetenceArea/1'),
      /not to the area of its code/,
    ],
    ['an area without competences', (d) => d['@graph'].splice(4, 1), /Area 2 has no competences/],
    [
      'no competences at all',
      (d) => (d['@graph'] = d['@graph'].filter((n) => n['@type'] !== 'Competence')),
      /no CompetenceArea or no Competence/,
    ],
  ];
  for (const [name, change, message] of broken) {
    it(`refuses ${name}`, () => {
      const document = sample();
      change(document);
      assert.throws(
        () => digcompTerms(document),
        (error) => {
          assert.ok(error instanceof LayoutError);
          assert.match(error.message, message);
          return true;
        },
      );
    });
  }
});

describe('digcompFrameworkFile', () => {
  it('carries the header and the checksum of the source', () => {
    const bytes = readFileSync(FIXTURE);
    const file = digcompFrameworkFile(bytes, 'sample.jsonld');
    assert.deepEqual(file.framework, DIGCOMP_FRAMEWORK);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    assert.ok(
      file.$comment.some((line) => line === `Source file: sample.jsonld (SHA-256 ${sha256}).`),
    );
  });

  it('refuses a file that is not JSON', () => {
    assert.throws(() => digcompFrameworkFile(Buffer.from('<rdf/>'), 'x'), LayoutError);
  });
});

describe('command line', () => {
  it('writes the file given with --out', () => {
    const dir = mkdtempSync(join(tmpdir(), 'digcomp-'));
    try {
      const out = join(dir, 'digcomp.json');
      const result = spawnSync(process.execPath, [SCRIPT, '--in', FIXTURE, '--out', out], {
        encoding: 'utf8',
      });
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /2 areas, 3 competences/);
      const written = readFileSync(out, 'utf8');
      assert.ok(written.endsWith('}\n'));
      assert.equal(JSON.parse(written).terms.length, 5);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exits with 64 without --in and with 1 on an unexpected layout', () => {
    assert.equal(spawnSync(process.execPath, [SCRIPT]).status, 64);
    assert.equal(spawnSync(process.execPath, [SCRIPT, '--in', SCRIPT]).status, 1);
  });
});

describe('the committed apps/api/db/frameworks/digcomp.json', () => {
  it('has the header of the script and its terms in generated order', () => {
    const file = JSON.parse(readFileSync(COMMITTED, 'utf8'));
    assert.deepEqual(file.framework, DIGCOMP_FRAMEWORK);
    assert.ok(
      file.$comment.some((line) => /^Source file: .+ \(SHA-256 [0-9a-f]{64}\)\.$/.test(line)),
    );
    const areas = file.terms.filter((t) => t.kind === 'area');
    const competences = file.terms.filter((t) => t.kind === 'competence');
    assert.equal(areas.length + competences.length, file.terms.length);
    for (const c of competences) assert.equal(c.parent, c.code.split('.')[0]);
    // Regenerating from the committed terms gives the same order.
    const graph = [
      ...areas.map((a) => ({
        '@type': 'CompetenceArea',
        '@id': `CompetenceArea/${a.code}`,
        name: a.label.en,
        description: a.description.en,
      })),
      ...competences.map((c) => ({
        '@type': 'Competence',
        '@id': `Competence/${c.code}`,
        name: c.label.en,
        description: c.description.en,
        competence_area_id: `CompetenceArea/${c.parent}`,
      })),
    ].reverse();
    assert.deepEqual(digcompTerms({ '@graph': graph }), file.terms);
  });
});
