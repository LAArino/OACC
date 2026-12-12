// SPDX-License-Identifier: EUPL-1.2
// Competence frameworks in the catalogue state and helpers (ADR-0019).
import { describe, expect, it } from 'vitest';
import type { CompetenceFramework, FacetValue } from '../app/types/catalogue';
import {
  activeFilterCount,
  competenceFilterTree,
  competenceLabel,
  competenceTagViews,
  emptySearchState,
  parseSearchState,
  restrictCompetences,
  stateFromFormData,
  toApiQuery,
  toRouteQuery,
  withoutCompetence,
  withoutFilters,
} from '../app/utils/catalogue';
import { fixtures } from './helpers/catalogue';

const frameworks = fixtures.reference.competence_frameworks as unknown as CompetenceFramework[];
const greencomp = frameworks[0]!;

describe('competence search state', () => {
  it('parses repeated and single references, dropping malformed ones and duplicates', () => {
    const state = parseSearchState({
      competence: [
        'greencomp:1.1',
        'greencomp:1.1',
        'Bad:1',
        'greencomp',
        'x:y',
        ' digcomp:2 ',
        null,
      ],
    });
    expect(state.competences).toEqual(['greencomp:1.1', 'digcomp:2']);
    expect(parseSearchState({ competence: 'greencomp:2' }).competences).toEqual(['greencomp:2']);
    expect(parseSearchState({}).competences).toEqual([]);
  });

  it('accepts at most 50 values', () => {
    const many = Array.from({ length: 80 }, (_, i) => `greencomp:${i}`);
    expect(parseSearchState({ competence: many }).competences).toHaveLength(50);
  });

  it('serialises in a stable order, for the route and for the API', () => {
    const a = parseSearchState({ competence: ['greencomp:2', 'greencomp:1.1'] });
    const b = parseSearchState({ competence: ['greencomp:1.1', 'greencomp:2'] });
    expect(toRouteQuery(a)).toEqual({ competence: ['greencomp:1.1', 'greencomp:2'] });
    expect(toRouteQuery(a)).toEqual(toRouteQuery(b));
    expect(toApiQuery(a).competence).toEqual(['greencomp:1.1', 'greencomp:2']);
    expect(toRouteQuery(emptySearchState())).toEqual({});
  });

  it('counts, removes and clears competence filters', () => {
    const state = parseSearchState({ competence: ['greencomp:1.1', 'greencomp:2'], q: 'x' });
    expect(activeFilterCount(state)).toBe(2);
    const rest = withoutCompetence({ ...state, page: 4 }, 'greencomp:1.1');
    expect(rest.competences).toEqual(['greencomp:2']);
    expect(rest.page).toBe(1);
    expect(withoutFilters(state).competences).toEqual([]);
  });

  it('reads competences from the catalogue form', () => {
    const form = new FormData();
    form.append('q', 'x');
    form.append('competence', 'greencomp:1.2');
    form.append('competence', 'greencomp:1');
    form.append('page', '3');
    const state = stateFromFormData(form);
    expect(state.competences).toEqual(['greencomp:1.2', 'greencomp:1']);
    expect(state.page).toBe(1);
  });
});

describe('restrictCompetences', () => {
  const state = parseSearchState({
    competence: ['greencomp:1.1', 'greencomp:9.9', 'unknown:1', 'digcomp:1'],
  });

  it('keeps references of listed frameworks and terms only', () => {
    expect(restrictCompetences(state, frameworks).competences).toEqual(['greencomp:1.1']);
  });

  it('keeps every reference of a framework whose terms are not listed', () => {
    const large = [{ ...greencomp, key: 'esco', terms: [], term_count: 9000 }];
    const s = parseSearchState({ competence: ['esco:anything', 'greencomp:1'] });
    expect(restrictCompetences(s, large).competences).toEqual(['esco:anything']);
  });

  it('drops them all when no framework is enabled, and keeps them without a reference', () => {
    expect(restrictCompetences(state, []).competences).toEqual([]);
    expect(restrictCompetences(state, null)).toBe(state);
    expect(restrictCompetences(state, undefined)).toBe(state);
  });
});

describe('competenceFilterTree', () => {
  const facet: FacetValue[] = [
    { value: '1', count: 2 },
    { value: '1.1', count: 2 },
    { value: '1.2', count: 1 },
  ];
  const shape = (nodes: ReturnType<typeof competenceFilterTree>) =>
    nodes.map((n) => [n.ref, n.count, n.checked, n.children.map((c) => [c.ref, c.count])]);

  it('nests the competences under their area, with counts', () => {
    expect(shape(competenceFilterTree(greencomp, facet, [], 'en'))).toEqual([
      [
        'greencomp:1',
        2,
        false,
        [
          ['greencomp:1.1', 2],
          ['greencomp:1.2', 1],
        ],
      ],
    ]);
  });

  it('keeps a selected term without results (count 0) and its area', () => {
    const tree = competenceFilterTree(
      greencomp,
      [{ value: '1.2', count: 1 }],
      ['greencomp:2'],
      'en',
    );
    expect(shape(tree)).toEqual([
      ['greencomp:1', 0, false, [['greencomp:1.2', 1]]],
      ['greencomp:2', 0, true, []],
    ]);
  });

  it('lists every term without counts when there are no facets', () => {
    const tree = competenceFilterTree(greencomp, undefined, ['greencomp:1.1'], 'en');
    expect(tree.map((n) => [n.ref, n.count])).toEqual([
      ['greencomp:1', null],
      ['greencomp:2', null],
    ]);
    expect(tree[0]!.children.map((c) => [c.ref, c.count, c.checked])).toEqual([
      ['greencomp:1.1', null, true],
      ['greencomp:1.2', null, false],
    ]);
  });

  it('is empty when no course is tagged and nothing is selected', () => {
    expect(competenceFilterTree(greencomp, [], [], 'en')).toEqual([]);
  });

  it('lists the facet entries flat for a framework whose terms are not listed', () => {
    const large = { key: 'esco', terms: [] };
    const tree = competenceFilterTree(
      large,
      [{ value: 'a', count: 3, label: { en: 'Alpha' } }],
      [],
      'en',
    );
    expect(tree.map((n) => [n.ref, n.label, n.count])).toEqual([['esco:a', 'Alpha', 3]]);
    expect(competenceFilterTree(large, undefined, [], 'en')).toEqual([]);
  });

  it('survives a cycle of broader terms', () => {
    const loop = {
      key: 'x1',
      terms: [
        { ...greencomp.terms[0]!, code: 'a', parents: ['b'] },
        { ...greencomp.terms[0]!, code: 'b', parents: ['a'] },
        { ...greencomp.terms[0]!, code: 'c', parents: [] },
      ],
    };
    expect(competenceFilterTree(loop, undefined, [], 'en').map((n) => n.code)).toEqual(['c']);
  });
});

describe('competence labels and tags', () => {
  it('resolves a reference against the reference data', () => {
    expect(competenceLabel(frameworks, 'greencomp:1.1', 'en')).toEqual({
      framework: 'GreenComp',
      term: 'Valuing sustainability',
    });
    expect(competenceLabel(frameworks, 'greencomp:7', 'en').term).toBeUndefined();
    expect(competenceLabel(undefined, 'greencomp:1', 'en').framework).toBeUndefined();
  });

  it('builds tag views, flags obsolete ones and drops malformed entries', () => {
    const views = competenceTagViews(
      [
        {
          framework: 'greencomp',
          code: '1.1',
          uri: null,
          label: { en: 'Valuing' },
          status: 'active',
        },
        {
          framework: 'greencomp',
          code: '2.9',
          uri: null,
          label: { en: 'Old' },
          status: 'obsolete',
        },
        null as never,
      ],
      'en',
    );
    expect(views).toEqual([
      {
        framework: 'greencomp',
        code: '1.1',
        ref: 'greencomp:1.1',
        label: 'Valuing',
        obsolete: false,
      },
      { framework: 'greencomp', code: '2.9', ref: 'greencomp:2.9', label: 'Old', obsolete: true },
    ]);
    expect(competenceTagViews(undefined, 'en')).toEqual([]);
  });
});
