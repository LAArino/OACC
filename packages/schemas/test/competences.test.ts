// SPDX-License-Identifier: EUPL-1.2
import { describe, expect, it } from 'vitest';
import {
  type CompetenceIndexFramework,
  checkCompetenceReferences,
  competenceFrameworkFile,
  course,
  courseSearchQuery,
  groupCompetenceFilters,
  normalizeCourseSearch,
  parseCompetenceRef,
  splitCompetenceCell,
} from '../src/index.js';

const header = {
  key: 'fw',
  version: '1.0',
  title: { en: 'Framework' },
  source_url: 'https://example.org/fw',
  licence: 'CC-BY-4.0',
  attribution: { text: { en: 'Framework, Example' } },
};
const term = (code: string, extra: Record<string, unknown> = {}) => ({
  code,
  kind: 'competence',
  label: { en: code },
  ...extra,
});
const parseFile = (terms: unknown[]) =>
  competenceFrameworkFile.safeParse({ framework: header, terms });
const messages = (terms: unknown[]): string[] => {
  const r = parseFile(terms);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe('competenceFrameworkFile', () => {
  it('accepts a minimal file and resolves defaults', () => {
    const r = parseFile([term('1.1')]);
    expect(r.success).toBe(true);
    expect(r.data?.terms[0]).toEqual({
      code: '1.1',
      parents: [],
      kind: 'competence',
      assignable: true,
      uri: null,
      label: { en: '1.1' },
      description: null,
      replaced_by: [],
      sort_order: 0,
    });
  });

  it.each([
    ['area', false],
    ['group', false],
    ['competence', true],
    ['skill', true],
    ['knowledge', true],
  ])('makes a %s assignable: %s by default', (kind, assignable) => {
    const r = parseFile([term('x', { kind })]);
    expect(r.data?.terms[0]?.assignable).toBe(assignable);
    const explicit = parseFile([term('x', { kind, assignable: !assignable })]);
    expect(explicit.data?.terms[0]?.assignable).toBe(!assignable);
  });

  it('takes parent or parents, not both', () => {
    const r = parseFile([
      term('a', { kind: 'area' }),
      term('b', { kind: 'area' }),
      term('c', { parent: 'a' }),
      term('d', { parents: ['a', 'b'] }),
    ]);
    expect(r.data?.terms.map((t) => t.parents)).toEqual([[], [], ['a'], ['a', 'b']]);
    expect(messages([term('a'), term('c', { parent: 'a', parents: ['a'] })])).toContain(
      'Give parent or parents',
    );
  });

  it('numbers sort_order by position', () => {
    const r = parseFile([term('c'), term('a'), term('b')]);
    expect(r.data?.terms.map((t) => [t.code, t.sort_order])).toEqual([
      ['c', 0],
      ['a', 1],
      ['b', 2],
    ]);
  });

  it('rejects a duplicate code and a duplicate URI', () => {
    expect(messages([term('a'), term('a')])).toContain('Duplicate code a');
    expect(
      messages([
        term('a', { uri: 'https://example.org/x' }),
        term('b', { uri: 'https://example.org/x' }),
      ]),
    ).toContain('Duplicate URI https://example.org/x');
  });

  it('rejects an unknown parent, a self parent and a cycle', () => {
    expect(messages([term('a', { parent: 'zz' })])).toContain('Unknown parent zz');
    expect(messages([term('a', { parent: 'a' })])).toContain('Unknown parent a');
    expect(
      messages([term('a', { parent: 'b' }), term('b', { parent: 'a' })]).some((m) =>
        m.includes('its own ancestor'),
      ),
    ).toBe(true);
  });

  it('rejects replaced_by pointing to an unknown, a retired or the same term', () => {
    const bad = 'is not a current term of the file';
    expect(messages([term('a', { replaced_by: ['zz'] })]).join()).toContain(bad);
    expect(messages([term('a', { replaced_by: ['a'] })]).join()).toContain(bad);
    expect(
      messages([
        term('a', { replaced_by: ['b'] }),
        term('b', { replaced_by: ['c'] }),
        term('c'),
      ]).join(),
    ).toContain(bad);
    expect(parseFile([term('a', { replaced_by: ['b'] }), term('b')]).success).toBe(true);
  });

  it('rejects an active term whose parent is retired, not a retired one', () => {
    const terms = (childRetired: boolean) => [
      term('n', { kind: 'area' }),
      term('p', { kind: 'area', replaced_by: ['n'] }),
      term('c', { parent: 'p', ...(childRetired ? { replaced_by: ['n'] } : {}) }),
    ];
    expect(messages(terms(false))).toContain('Parent p is retired');
    expect(parseFile(terms(true)).success).toBe(true);
  });

  it('rejects unknown members and an empty term list', () => {
    expect(parseFile([term('a', { typo: 1 })]).success).toBe(false);
    expect(parseFile([]).success).toBe(false);
  });
});

const frameworks: CompetenceIndexFramework[] = [
  {
    key: 'aa',
    enabled: true,
    terms: [
      { code: '1', uri: null, assignable: false, status: 'active' },
      { code: '1.1', uri: 'https://example.org/aa/1.1', assignable: true, status: 'active' },
      { code: '1.2', uri: null, assignable: true, status: 'active' },
      { code: '1.9', uri: null, assignable: true, status: 'obsolete' },
    ],
  },
  {
    key: 'bb',
    enabled: true,
    terms: [{ code: 'x', uri: null, assignable: true, status: 'active' }],
  },
  {
    key: 'off',
    enabled: false,
    terms: [{ code: 'y', uri: 'https://example.org/off/y', assignable: true, status: 'active' }],
  },
];
const errorsOf = (input: string[], existing?: string[]) => {
  const r = checkCompetenceReferences(input, frameworks, existing);
  return r.ok ? [] : r.errors.map((e) => [e.index, e.code, e.detail]);
};

describe('checkCompetenceReferences', () => {
  it('returns the stored form, resolves URIs, drops duplicates and orders by framework and term', () => {
    const r = checkCompetenceReferences(
      ['bb:x', ' aa:1.2 ', 'https://example.org/aa/1.1', 'aa:1.1', 'aa:1.2'],
      frameworks,
    );
    expect(r).toEqual({ ok: true, value: ['aa:1.1', 'aa:1.2', 'bb:x'] });
  });

  it('accepts an empty list', () => {
    expect(checkCompetenceReferences([], frameworks)).toEqual({ ok: true, value: [] });
  });

  it('reports every error code with its position', () => {
    expect(
      errorsOf(['aa:1.1', 'aa:7', 'nope:1', 'free text', 'aa:1', 'aa:1.9', 'off:y', ' '], []),
    ).toEqual([
      [1, 'oecp.content.unknown_competence', 'aa:7'],
      [2, 'oecp.content.unknown_competence', 'nope:1'],
      [3, 'oecp.content.unknown_competence', 'free text'],
      [4, 'oecp.content.competence_not_assignable', 'aa:1'],
      [5, 'oecp.content.obsolete_competence', 'aa:1.9'],
      [6, 'oecp.content.competence_framework_disabled', 'off:y'],
      [7, 'oecp.content.unknown_competence', ''],
    ]);
  });

  it('keeps an obsolete term the course already has, rejects any other', () => {
    expect(checkCompetenceReferences(['aa:1.9'], frameworks, ['aa:1.9'])).toEqual({
      ok: true,
      value: ['aa:1.9'],
    });
    expect(errorsOf(['aa:1.9'], ['aa:1.1'])).toEqual([
      [0, 'oecp.content.obsolete_competence', 'aa:1.9'],
    ]);
  });

  it('lets obsolete terms pass without existing tags (the browser does not know them)', () => {
    expect(checkCompetenceReferences(['aa:1.9'], frameworks)).toEqual({
      ok: true,
      value: ['aa:1.9'],
    });
  });

  it('answers disabled for any term of a disabled framework, unknown for a code it lacks', () => {
    expect(errorsOf(['off:y', 'https://example.org/off/y', 'off:zz'])).toEqual([
      [0, 'oecp.content.competence_framework_disabled', 'off:y'],
      [1, 'oecp.content.competence_framework_disabled', 'https://example.org/off/y'],
      [2, 'oecp.content.competence_framework_disabled', 'off:zz'],
    ]);
  });
});

describe('splitCompetenceCell and parseCompetenceRef', () => {
  it('splits on pipes, trims, drops empties and duplicates', () => {
    expect(splitCompetenceCell(' aa:1.1 | bb:x ||aa:1.1 ')).toEqual(['aa:1.1', 'bb:x']);
    expect(splitCompetenceCell('')).toEqual([]);
    expect(splitCompetenceCell('  | ')).toEqual([]);
  });

  it('parses a reference and rejects text that is not one', () => {
    expect(parseCompetenceRef('greencomp:1.1')).toEqual({ framework: 'greencomp', code: '1.1' });
    expect(parseCompetenceRef('greencomp:')).toBeNull();
    expect(parseCompetenceRef('Green:1')).toBeNull();
    expect(parseCompetenceRef('a:b:c')).toBeNull();
    expect(parseCompetenceRef('https://example.org/x')).toBeNull();
  });
});

describe('competence filter of the public API', () => {
  const search = (competence: unknown) =>
    normalizeCourseSearch(courseSearchQuery.parse({ competence }));

  it('groups values by framework, dropping duplicates', () => {
    expect(groupCompetenceFilters(['aa:1', 'aa:2', 'bb:x', 'aa:1', 'bad'])).toEqual({
      aa: ['1', '2'],
      bb: ['x'],
    });
  });

  it('accepts one value or a repeated parameter', () => {
    expect(search('aa:1.1').competences).toEqual({ aa: ['1.1'] });
    expect(search(['aa:1.1', 'aa:1.2', 'bb:x']).competences).toEqual({
      aa: ['1.1', '1.2'],
      bb: ['x'],
    });
  });

  it('rejects more than 50 values and malformed ones', () => {
    const many = Array.from({ length: 51 }, (_, i) => `aa:${i}`);
    expect(courseSearchQuery.safeParse({ competence: many }).success).toBe(false);
    expect(courseSearchQuery.safeParse({ competence: many.slice(0, 50) }).success).toBe(true);
    expect(courseSearchQuery.safeParse({ competence: 'no-colon' }).success).toBe(false);
    expect(courseSearchQuery.safeParse({ competence: ['aa:1', 'AA:1'] }).success).toBe(false);
  });
});

describe('canonical course', () => {
  it('has no competences key when none is given (content hashes stay as they were)', () => {
    const parsed = course.parse({
      ext_id: 'c-1',
      status: 'draft',
      ects: 5,
      level: 'master',
      texts: { en: { title: 'Course' } },
    });
    expect(Object.keys(parsed)).not.toContain('competences');
    expect(course.parse({ ...parsed, competences: [] })).toHaveProperty('competences', []);
  });
});
