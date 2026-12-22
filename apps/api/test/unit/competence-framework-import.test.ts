// SPDX-License-Identifier: EUPL-1.2
import { type CompetenceFrameworkFile, competenceFrameworkFile } from '@oecp/schemas';
import { describe, expect, it } from 'vitest';
import {
  type CurrentFrameworkState,
  type CurrentTerm,
  type FrameworkImportPlan,
  planFrameworkImport,
} from '../../src/competences/framework-import.js';

type FileTerm = Record<string, unknown> & { code: string };

function file(version: string, terms: FileTerm[], key = 'fw'): CompetenceFrameworkFile {
  return competenceFrameworkFile.parse({
    framework: {
      key,
      version,
      title: { en: 'Framework' },
      source_url: 'https://example.org/fw',
      licence: 'CC-BY-4.0',
      attribution: { text: { en: 'Framework, Example' } },
    },
    terms,
  });
}

const area = (code: string, extra: Record<string, unknown> = {}): FileTerm => ({
  code,
  kind: 'area',
  label: { en: `Area ${code}` },
  ...extra,
});
const comp = (code: string, parent: string, extra: Record<string, unknown> = {}): FileTerm => ({
  code,
  parent,
  kind: 'competence',
  label: { en: `Competence ${code}` },
  ...extra,
});

/** The state a file leaves behind (what an earlier import stored). */
function stored(f: CompetenceFrameworkFile, patch: Partial<CurrentTerm>[] = []): CurrentTerm[] {
  return f.terms.map((t, i) => ({
    code: t.code,
    uri: t.uri,
    kind: t.kind,
    assignable: t.assignable,
    label: t.label as CurrentTerm['label'],
    description: t.description as CurrentTerm['description'],
    status: t.replaced_by.length > 0 ? 'obsolete' : 'active',
    obsolete_since_version: t.replaced_by.length > 0 ? f.framework.version : null,
    replaced_by: t.replaced_by,
    sort_order: t.sort_order,
    parents: t.parents,
    ...patch[i],
  }));
}

const state = (
  version: string | null,
  terms: CurrentTerm[],
  foreignUris: [string, string][] = [],
): CurrentFrameworkState => ({ version, terms, foreignUris: new Map(foreignUris) });

const NONE = new Map<string, number>();
const confirm = { confirmObsolete: true };
const noConfirm = { confirmObsolete: false };

function ok(result: ReturnType<typeof planFrameworkImport>): FrameworkImportPlan {
  if (!result.ok) throw new Error(`Refused: ${result.reasons.join(' | ')}`);
  return result;
}
const actions = (p: FrameworkImportPlan) =>
  Object.fromEntries(p.terms.map((t) => [t.code, t.action]));

const V1_INPUT = (): FileTerm[] => [
  area('1'),
  comp('1.1', '1'),
  comp('1.2', '1'),
  area('2'),
  comp('2.1', '2'),
];
const V1 = file('1.0', [
  area('1'),
  comp('1.1', '1'),
  comp('1.2', '1'),
  area('2'),
  comp('2.1', '2'),
]);

describe('planFrameworkImport', () => {
  it('creates everything on the first import', () => {
    const plan = ok(planFrameworkImport(V1, state(null, []), NONE, noConfirm));
    expect(plan.firstImport).toBe(true);
    expect(plan.report).toEqual({
      key: 'fw',
      version: '1.0',
      previous_version: null,
      created: 5,
      updated: 0,
      unchanged: 0,
      obsoleted: [],
      reactivated: [],
    });
    expect(plan.terms.every((t) => t.action === 'create' && t.status === 'active')).toBe(true);
    expect(plan.ancestors.get('1.1')).toEqual(['1']);
    expect(plan.ancestors.get('1')).toEqual([]);
  });

  it('is idempotent: re-importing the same file changes nothing', () => {
    const plan = ok(planFrameworkImport(V1, state('1.0', stored(V1)), NONE, noConfirm));
    expect(plan.firstImport).toBe(false);
    expect(plan.report).toMatchObject({
      created: 0,
      updated: 0,
      unchanged: 5,
      previous_version: '1.0',
    });
    expect(plan.report.obsoleted).toEqual([]);
    expect(plan.terms.every((t) => t.action === 'unchanged')).toBe(true);
  });

  it('updates a term whose text, kind, uri, order or parents differ', () => {
    const v2 = file('1.1', [
      area('1'),
      comp('1.1', '1', { label: { en: 'Renamed' } }),
      comp('1.2', '2'),
      area('2'),
      comp('2.1', '2', { uri: 'https://example.org/2.1' }),
    ]);
    const plan = ok(planFrameworkImport(v2, state('1.0', stored(V1)), NONE, noConfirm));
    expect(actions(plan)).toEqual({
      '1': 'unchanged',
      '1.1': 'update',
      '1.2': 'update',
      '2': 'unchanged',
      '2.1': 'update',
    });
    expect(plan.report).toMatchObject({ created: 0, updated: 3, unchanged: 2 });
    const moved = plan.terms.find((t) => t.code === '1.2');
    expect(moved).toMatchObject({ edgesChanged: true, parents: ['2'] });
    expect(plan.ancestors.get('1.2')).toEqual(['2']);
  });

  it('creates the terms a new version adds', () => {
    const v2 = file('1.1', [...V1_INPUT(), comp('2.2', '2')]);
    const plan = ok(planFrameworkImport(v2, state('1.0', stored(V1)), NONE, noConfirm));
    expect(plan.report).toMatchObject({ created: 1, unchanged: 5 });
    expect(plan.terms.find((t) => t.code === '2.2')).toMatchObject({
      action: 'create',
      status: 'active',
      obsolete_since_version: null,
    });
  });

  it('makes obsolete a term the file no longer has, keeping its edges', () => {
    const v2 = file('1.1', [area('1'), comp('1.1', '1'), area('2'), comp('2.1', '2')]);
    const plan = ok(planFrameworkImport(v2, state('1.0', stored(V1)), NONE, noConfirm));
    expect(plan.report.obsoleted).toEqual([
      { code: '1.2', label: { en: 'Competence 1.2' }, replaced_by: [], courses: 0 },
    ]);
    expect(plan.terms.find((t) => t.code === '1.2')).toMatchObject({
      action: 'obsolete',
      file: null,
      status: 'obsolete',
      obsolete_since_version: '1.1',
      parents: ['1'],
    });
    expect(plan.ancestors.get('1.2')).toEqual(['1']);
  });

  it('retires a term with replaced_by and reports the replacement', () => {
    const v2 = file('1.1', [
      area('1'),
      comp('1.1', '1'),
      comp('1.2', '1', { replaced_by: ['1.1'] }),
      area('2'),
      comp('2.1', '2'),
    ]);
    const plan = ok(
      planFrameworkImport(v2, state('1.0', stored(V1)), new Map([['1.2', 3]]), confirm),
    );
    expect(plan.report.obsoleted).toEqual([
      { code: '1.2', label: { en: 'Competence 1.2' }, replaced_by: ['1.1'], courses: 3 },
    ]);
    expect(plan.terms.find((t) => t.code === '1.2')).toMatchObject({
      action: 'obsolete',
      obsolete_since_version: '1.1',
      replaced_by: ['1.1'],
    });
    expect(plan.obsoleteInUse).toEqual([
      { code: '1.2', label: { en: 'Competence 1.2' }, replaced_by: ['1.1'], courses: 3 },
    ]);
  });

  it('inserts a term first seen with replaced_by as obsolete', () => {
    const v2 = file('1.1', [...V1_INPUT(), comp('1.3', '1', { replaced_by: ['1.1'] })]);
    const plan = ok(planFrameworkImport(v2, state('1.0', stored(V1)), NONE, noConfirm));
    expect(plan.terms.find((t) => t.code === '1.3')).toMatchObject({
      action: 'create',
      status: 'obsolete',
      obsolete_since_version: '1.1',
    });
    expect(plan.report.created).toBe(1);
    expect(plan.report.obsoleted).toEqual([]);
  });

  it('keeps the earlier obsolete_since_version of a term that was already obsolete', () => {
    const v1 = file('1.0', [area('1'), comp('1.1', '1'), comp('1.2', '1')]);
    const current = stored(v1, [{}, {}, { status: 'obsolete', obsolete_since_version: '0.9' }]);
    const v2 = file('1.1', [area('1'), comp('1.1', '1')]);
    const plan = ok(planFrameworkImport(v2, state('1.0', current), NONE, noConfirm));
    expect(plan.terms.find((t) => t.code === '1.2')).toMatchObject({
      action: 'keep',
      obsolete_since_version: '0.9',
    });
    expect(plan.report.obsoleted).toEqual([]);
  });

  it('reactivates a term that comes back without replaced_by', () => {
    const current = stored(V1, [
      {},
      { status: 'obsolete', obsolete_since_version: '0.9', replaced_by: ['1.2'] },
    ]);
    const v2 = file('1.1', V1_INPUT());
    const plan = ok(planFrameworkImport(v2, state('1.0', current), NONE, noConfirm));
    expect(plan.report.reactivated).toEqual(['1.1']);
    expect(plan.report.updated).toBe(0);
    expect(plan.terms.find((t) => t.code === '1.1')).toMatchObject({
      action: 'reactivate',
      status: 'active',
      obsolete_since_version: null,
      replaced_by: [],
      fieldsChanged: true,
    });
  });

  it('computes transitive ancestors over several levels and several parents', () => {
    const f = file('1.0', [
      area('a'),
      { code: 'b', parent: 'a', kind: 'group', label: { en: 'B' } },
      { code: 'c', parent: 'b', kind: 'competence', label: { en: 'C' } },
      { code: 'd', parents: ['a', 'c'], kind: 'skill', label: { en: 'D' } },
    ]);
    const plan = ok(planFrameworkImport(f, state(null, []), NONE, noConfirm));
    expect(plan.ancestors.get('c')).toEqual(['a', 'b']);
    expect(plan.ancestors.get('d')).toEqual(['a', 'b', 'c']);
  });

  it('lists each ancestor once when a term reaches it by two paths', () => {
    const f = file('1.0', [
      area('top'),
      { code: 'l', parent: 'top', kind: 'group', label: { en: 'L' } },
      { code: 'r', parent: 'top', kind: 'group', label: { en: 'R' } },
      { code: 'x', parents: ['l', 'r'], kind: 'skill', label: { en: 'X' } },
    ]);
    const plan = ok(planFrameworkImport(f, state(null, []), NONE, noConfirm));
    expect(plan.ancestors.get('x')).toEqual(['l', 'r', 'top']);
  });

  describe('refusals', () => {
    it('refuses a URI that belongs to a term of another framework', () => {
      const f = file('1.0', [area('1', { uri: 'https://example.org/x' })]);
      const result = planFrameworkImport(
        f,
        state(null, [], [['https://example.org/x', 'other:9']]),
        NONE,
        confirm,
      );
      expect(result).toMatchObject({ ok: false });
      expect(!result.ok && result.reasons[0]).toContain('other:9');
    });

    it.each([
      ['an added term', file('1.0', [...V1_INPUT(), comp('2.2', '2')]), /2\.2 is added/],
      [
        'a removed term',
        file('1.0', [area('1'), comp('1.1', '1'), area('2'), comp('2.1', '2')]),
        /1\.2 is removed/,
      ],
      [
        'a changed kind',
        file('1.0', [
          area('1'),
          comp('1.1', '1', { kind: 'skill' }),
          comp('1.2', '1'),
          area('2'),
          comp('2.1', '2'),
        ]),
        /1\.1: kind changed/,
      ],
      [
        'a changed assignable',
        file('1.0', [
          area('1'),
          comp('1.1', '1', { assignable: false }),
          comp('1.2', '1'),
          area('2'),
          comp('2.1', '2'),
        ]),
        /assignable changed/,
      ],
      [
        'a changed uri',
        file('1.0', [
          area('1'),
          comp('1.1', '1', { uri: 'https://example.org/n' }),
          comp('1.2', '1'),
          area('2'),
          comp('2.1', '2'),
        ]),
        /uri changed/,
      ],
      [
        'a changed parent',
        file('1.0', [area('1'), comp('1.1', '2'), comp('1.2', '1'), area('2'), comp('2.1', '2')]),
        /parents changed/,
      ],
      [
        'a new replaced_by',
        file('1.0', [
          area('1'),
          comp('1.1', '1', { replaced_by: ['1.2'] }),
          comp('1.2', '1'),
          area('2'),
          comp('2.1', '2'),
        ]),
        /replaced_by changed/,
      ],
    ])('refuses %s within the same version', (_name, changed, message) => {
      const result = planFrameworkImport(changed, state('1.0', stored(V1)), NONE, confirm);
      expect(result.ok).toBe(false);
      expect(!result.ok && result.reasons.join(' ')).toMatch(message);
      expect(!result.ok && result.reasons.join(' ')).toContain('needs a new version');
    });

    it('accepts label, description and order fixes within the same version', () => {
      const fixed = file('1.0', [
        area('2', { label: { en: 'Area two, fixed' } }),
        comp('2.1', '2', { description: { en: 'Added definition.' } }),
        area('1'),
        comp('1.2', '1'),
        comp('1.1', '1'),
      ]);
      const plan = ok(planFrameworkImport(fixed, state('1.0', stored(V1)), NONE, noConfirm));
      expect(plan.report).toMatchObject({ created: 0, obsoleted: [] });
      expect(plan.report.updated).toBe(5);
      expect(plan.terms.every((t) => t.action === 'update' || t.action === 'unchanged')).toBe(true);
    });

    it('refuses a term in use becoming obsolete without confirmation, listing it', () => {
      const v2 = file('1.1', [area('1'), comp('1.1', '1'), area('2'), comp('2.1', '2')]);
      const usage = new Map([['1.2', 4]]);
      const refused = planFrameworkImport(v2, state('1.0', stored(V1)), usage, noConfirm);
      expect(refused.ok).toBe(false);
      const text = !refused.ok ? refused.reasons.join(' ') : '';
      expect(text).toContain('1.2');
      expect(text).toContain('4 courses');
      expect(text).toContain('--dry-run');
      expect(text).toContain('--confirm-obsolete');
      const accepted = ok(planFrameworkImport(v2, state('1.0', stored(V1)), usage, confirm));
      expect(accepted.report.obsoleted[0]).toMatchObject({ code: '1.2', courses: 4 });
    });

    it('reports instead of refusing on a dry run, counting terms and course tags', () => {
      const v2 = file('1.1', [area('1'), comp('1.1', '1'), area('2')]);
      const usage = new Map([
        ['1.2', 4],
        ['2.1', 1],
      ]);
      const dry = ok(
        planFrameworkImport(v2, state('1.0', stored(V1)), usage, { ...noConfirm, dryRun: true }),
      );
      expect(dry.unconfirmedObsolete).toEqual({ terms: 2, courseTags: 5 });
      expect(dry.report.obsoleted.map((o) => o.code)).toEqual(['1.2', '2.1']);
      const confirmed = ok(
        planFrameworkImport(v2, state('1.0', stored(V1)), usage, { ...confirm, dryRun: true }),
      );
      expect(confirmed.unconfirmedObsolete).toBeNull();
    });

    it('still refuses structural errors on a dry run', () => {
      const changed = file('1.0', [...V1_INPUT(), comp('2.2', '2')]);
      const result = planFrameworkImport(changed, state('1.0', stored(V1)), NONE, {
        ...confirm,
        dryRun: true,
      });
      expect(result.ok).toBe(false);
    });

    describe('with a scope (ESCO collections)', () => {
      const scoped = (version: string, terms: FileTerm[], ...collections: string[]) => ({
        ...file(version, terms),
        scope: { collections, languages: ['en'] },
      });
      const digital = scoped('1.0', [area('1'), comp('1.1', '1')], 'digital');
      const both = scoped(
        '1.0',
        [
          area('1'),
          comp('1.1', '1', { parent: undefined, parents: ['1', '1.2'] }),
          comp('1.2', '1'),
        ],
        'digital',
        'green',
      );
      const from = (f: typeof digital, patch: Partial<CurrentTerm>[] = []) => ({
        ...state('1.0', stored(f, patch)),
        scope: f.scope,
      });

      it('adds and re-links terms within a version when the collections change', () => {
        const plan = ok(planFrameworkImport(both, from(digital), NONE, noConfirm));
        expect(actions(plan)).toEqual({ '1': 'unchanged', '1.1': 'update', '1.2': 'create' });
        expect(plan.ancestors.get('1.1')).toEqual(['1', '1.2']);
      });

      it('retires what a smaller scope leaves out, and asks when courses use it', () => {
        const refused = planFrameworkImport(digital, from(both), new Map([['1.2', 3]]), noConfirm);
        expect(refused.ok).toBe(false);
        const plan = ok(planFrameworkImport(digital, from(both), new Map([['1.2', 3]]), confirm));
        expect(plan.report.obsoleted).toMatchObject([{ code: '1.2', courses: 3 }]);
      });

      it('brings back within the version a term that a smaller scope had retired', () => {
        const narrowed = {
          ...from(both, [{}, {}, { status: 'obsolete', obsolete_since_version: '1.0' }]),
          scope: digital.scope,
        };
        const plan = ok(planFrameworkImport(both, narrowed, NONE, noConfirm));
        expect(plan.report.reactivated).toEqual(['1.2']);
      });

      it('still refuses, within a version, new terms in the same scope and a changed kind', () => {
        const same = { ...both, scope: digital.scope };
        expect(planFrameworkImport(same, from(digital), NONE, confirm).ok).toBe(false);
        const kind = scoped(
          '1.0',
          [area('1'), comp('1.1', '1', { kind: 'skill' }), comp('1.2', '1')],
          'digital',
          'green',
        );
        expect(planFrameworkImport(kind, from(digital), NONE, confirm).ok).toBe(false);
      });

      it('sees other names as a change of the term', () => {
        const named = scoped(
          '1.0',
          [area('1'), comp('1.1', '1', { alt_labels: { en: ['Other'] } })],
          'digital',
        );
        const plan = ok(planFrameworkImport(named, from(digital), NONE, noConfirm));
        expect(actions(plan)).toEqual({ '1': 'unchanged', '1.1': 'update' });
      });
    });

    it('refuses a new term that takes the URI of an absent term of the same framework', () => {
      const v1 = file('1.0', [area('1'), comp('1.1', '1', { uri: 'https://example.org/u' })]);
      const v2 = file('1.1', [area('1'), comp('1.9', '1', { uri: 'https://example.org/u' })]);
      const result = planFrameworkImport(v2, state('1.0', stored(v1)), NONE, confirm);
      expect(result.ok).toBe(false);
      const text = !result.ok ? result.reasons.join(' ') : '';
      expect(text).toContain('1.9');
      expect(text).toContain('1.1');
      expect(text).toContain('https://example.org/u');
      expect(text).toContain('obsolete');
    });

    it('accepts two terms that swap URIs', () => {
      const v1 = file('1.0', [
        area('1'),
        comp('1.1', '1', { uri: 'https://example.org/a' }),
        comp('1.2', '1', { uri: 'https://example.org/b' }),
      ]);
      const v2 = file('1.1', [
        area('1'),
        comp('1.1', '1', { uri: 'https://example.org/b' }),
        comp('1.2', '1', { uri: 'https://example.org/a' }),
      ]);
      const plan = ok(planFrameworkImport(v2, state('1.0', stored(v1)), NONE, confirm));
      expect(plan.report.updated).toBe(2);
    });

    it('does not ask for confirmation when nobody uses the terms', () => {
      const v2 = file('1.1', [area('1'), comp('1.1', '1'), area('2'), comp('2.1', '2')]);
      expect(planFrameworkImport(v2, state('1.0', stored(V1)), NONE, noConfirm).ok).toBe(true);
    });
  });
});
