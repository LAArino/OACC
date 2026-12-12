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

  it('ships GreenComp and DigComp', () => {
    expect(FILES).toEqual(expect.arrayContaining(['digcomp.json', 'greencomp.json']));
  });

  it.each([
    ['greencomp.json', '2022', 4, 12],
    ['digcomp.json', '3.0', 5, 21],
  ])('%s has version %s, %i areas and %i competences', (name, version, areas, competences) => {
    const file = competenceFrameworkFile.parse(
      JSON.parse(readFileSync(new URL(name, `file://${DIR}`), 'utf8')),
    );
    expect(file.framework.version).toBe(version);
    expect(file.framework.licence).toBe('CC-BY-4.0');
    expect(file.framework.attribution.changes).not.toBeNull();
    const kinds = file.terms.map((t) => t.kind);
    expect(kinds.filter((k) => k === 'area')).toHaveLength(areas);
    expect(kinds.filter((k) => k === 'competence')).toHaveLength(competences);
    // Areas are not assignable; each competence belongs to the area of its code.
    for (const t of file.terms) {
      expect(t.assignable).toBe(t.kind === 'competence');
      expect(t.parents).toEqual(t.kind === 'area' ? [] : [t.code.split('.')[0]]);
      expect(t.uri).toBeNull();
    }
  });
});
