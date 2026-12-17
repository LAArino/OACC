// SPDX-License-Identifier: EUPL-1.2
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { competenceFrameworkFile } from '@oecp/schemas';
import { describe, expect, it } from 'vitest';

const DIR = fileURLToPath(new URL('../../db/frameworks/', import.meta.url));
const FILES = existsSync(DIR)
  ? readdirSync(DIR)
      .filter((f) => f.endsWith('.json'))
      .sort()
  : [];

describe('framework files shipped in db/frameworks', () => {
  it.each(FILES.map((f) => [f]))('%s is a valid framework file named after its key', (name) => {
    const raw: unknown = JSON.parse(readFileSync(new URL(name, `file://${DIR}`), 'utf8'));
    const parsed = competenceFrameworkFile.safeParse(raw);
    expect(parsed.success ? [] : parsed.error.issues).toEqual([]);
    if (parsed.success) expect(`${parsed.data.framework.key}.json`).toBe(name);
  });

  it('ships the six European frameworks, each with its provenance page', () => {
    const shipped = ['digcomp', 'entrecomp', 'greencomp', 'lifecomp', 'researchcomp', 'rmcomp'];
    expect(FILES).toEqual(expect.arrayContaining(shipped.map((key) => `${key}.json`)));
    for (const key of shipped) expect(existsSync(`${DIR}${key}.md`), `${key}.md`).toBe(true);
  });

  it.each([
    ['greencomp.json', '2022', 'CC-BY-4.0', 4, 12],
    ['digcomp.json', '3.0', 'CC-BY-4.0', 5, 21],
    ['researchcomp.json', '2025', 'CC-BY-4.0', 7, 39],
    ['rmcomp.json', '2025', 'CC-BY-4.0', 7, 50],
    ['entrecomp.json', '2016', 'LicenseRef-EC-reuse', 3, 15],
    ['lifecomp.json', '2020', 'CC-BY-4.0', 3, 9],
  ])(
    '%s has version %s, licence %s, %i areas and %i competences',
    (name, version, licence, areas, competences) => {
      const file = competenceFrameworkFile.parse(
        JSON.parse(readFileSync(new URL(name, `file://${DIR}`), 'utf8')),
      );
      expect(file.framework.version).toBe(version);
      expect(file.framework.licence).toBe(licence);
      expect(file.framework.attribution.licence_url).not.toBeNull();
      expect(file.framework.attribution.changes).not.toBeNull();
      const kinds = file.terms.map((t) => t.kind);
      expect(kinds.filter((k) => k === 'area')).toHaveLength(areas);
      expect(kinds.filter((k) => k === 'competence')).toHaveLength(competences);
      // The area of a competence is the part of its code before the full stop
      // (`1.1`, `DR.6`), or its first letter where the code has none (`P1`).
      const areaOf = (code: string): string =>
        code.includes('.') ? code.slice(0, code.indexOf('.')) : code.slice(0, 1);
      const areaCodes = new Set(file.terms.filter((t) => t.kind === 'area').map((t) => t.code));
      for (const t of file.terms) {
        // Areas are not assignable; each competence belongs to the area of its code
        // and carries the publisher's description.
        expect(t.assignable).toBe(t.kind === 'competence');
        expect(t.parents).toEqual(t.kind === 'area' ? [] : [areaOf(t.code)]);
        if (t.kind === 'competence') {
          expect(areaCodes.has(areaOf(t.code))).toBe(true);
          expect((t.description?.en ?? '').trim()).not.toBe('');
        }
        expect(t.uri).toBeNull();
      }
    },
  );
});
