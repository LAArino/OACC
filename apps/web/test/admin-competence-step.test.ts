// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment nuxt
// The Competences step of the course wizard (ADR-0019): present only with an enabled
// framework, checkboxes grouped by area with descriptions, obsolete tags, the payloads
// of create / replace / overrides and the mapping of the four server codes.
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminCourseEditor from '../app/components/AdminCourseEditor.vue';
import { courseInputFromForm, courseFormFromCourse } from '../app/utils/adminCourseForm';
import { createFakeFetch, type FakeRequest, ORG_ID, type Route } from './helpers/admin';
import {
  competenceFramework,
  COURSE_ID,
  course,
  courseTag,
  reference,
  validationProblem,
} from './helpers/adminCourses';
import { axeViolations } from './helpers/catalogue';

const net = vi.hoisted(() => ({
  fetch: undefined as
    | undefined
    | (((...args: unknown[]) => unknown) & {
        create: (...args: unknown[]) => unknown;
      }),
}));
mockNuxtImport('$fetch', () =>
  Object.assign((...args: unknown[]) => net.fetch!(...args), {
    create: (...args: unknown[]) => net.fetch!.create(...args),
  }),
);
mockNuxtImport('useAuth', () => () => ({
  user: { value: null },
  isAuthenticated: { value: true },
  accessToken: { value: 'token' },
  login: async () => undefined,
  logout: async () => undefined,
  handleCallback: async () => '/en/admin',
  renewSession: async () => true,
  freshAccessToken: async () => 'token',
}));

const PUT = `PUT /api/admin/v1/courses/${COURSE_ID}`;
const POST = `POST /api/admin/v1/organizations/${ORG_ID}/courses`;
const OVERRIDES = `PATCH /api/admin/v1/courses/${COURSE_ID}/overrides`;

let calls: FakeRequest[] = [];
function serve(routes: Record<string, Route>) {
  const fake = createFakeFetch(routes);
  calls = fake.calls;
  net.fetch = fake.fetch;
}
const callsTo = (key: string) => calls.filter((c) => `${c.method} ${c.url}` === key);
const ok =
  (body: unknown, status = 200): Route =>
  () => ({ status, body: structuredClone(body) });

const mounted: { unmount: () => void }[] = [];
beforeEach(() => serve({}));
afterEach(() => {
  mounted.splice(0).forEach((w) => w.unmount());
  document.body.innerHTML = '';
});

async function mountEditor(props: { reference?: object; course?: object | null } = {}) {
  const w = await mountSuspended(AdminCourseEditor, {
    props: {
      orgId: ORG_ID,
      reference: props.reference ?? reference({ competence_frameworks: [competenceFramework()] }),
      course: props.course === undefined ? course() : props.course,
    } as never,
    attachTo: document.body,
  });
  mounted.push(w);
  await flushPromises();
  return w;
}
type Wrapper = Awaited<ReturnType<typeof mountEditor>>;
const stepButtons = (w: Wrapper) => w.findAll('.admin-steps button').map((b) => b.text());
async function goTo(w: Wrapper, name: string) {
  const b = w.findAll('.admin-steps button').find((x) => x.text().includes(name));
  await b!.trigger('click');
  await flushPromises();
}
const save = async (w: Wrapper, text = 'Save') => {
  await w
    .findAll('button')
    .find((b) => b.text() === text)!
    .trigger('click');
  await flushPromises();
};
const box = (w: Wrapper, code: string, fw = 'greencomp') =>
  w.find<HTMLInputElement>(`[id="course-competences-${fw}-${code.replace('.', '-')}"]`);

const BASE_STEPS = ['1 Basics', '2 Texts', '3 Attributes', '4 Review and status'];

describe('step presence', () => {
  it('keeps the four steps and sends no competences without an enabled framework', async () => {
    serve({ [PUT]: ok(course()) });
    const w = await mountEditor({ reference: reference() });
    expect(stepButtons(w)).toEqual(BASE_STEPS);
    await save(w);
    expect(callsTo(PUT)[0]!.body).not.toHaveProperty('competences');
  });

  it('ignores a framework that is disabled', async () => {
    serve({ [PUT]: ok(course()) });
    const w = await mountEditor({
      reference: reference({ competence_frameworks: [competenceFramework({ enabled: false })] }),
    });
    expect(stepButtons(w)).toEqual(BASE_STEPS);
    await save(w);
    expect(callsTo(PUT)[0]!.body).not.toHaveProperty('competences');
  });

  it('adds the Competences step before the review with an enabled framework', async () => {
    const w = await mountEditor();
    expect(stepButtons(w)).toEqual([
      '1 Basics',
      '2 Texts',
      '3 Attributes',
      '4 Competences',
      '5 Review and status',
    ]);
    await goTo(w, 'Competences');
    expect(w.find('#course-step-heading').text()).toBe('Step 4 of 5: Competences');
    await goTo(w, 'Review');
    expect(w.find('#course-step-heading').text()).toBe('Step 5 of 5: Review and status');
  });
});

describe('the picker', () => {
  it('groups competences by area with descriptions, and never offers areas or unowned obsolete terms', async () => {
    const w = await mountEditor();
    await goTo(w, 'Competences');
    const set = w.find('fieldset[data-framework="greencomp"]');
    expect(set.find('legend').text()).toBe('GreenComp');
    const areas = set.findAll('fieldset[data-area]');
    expect(areas.map((a) => a.find('legend').text())).toEqual([
      'Embodying sustainability values',
      'Embracing complexity in sustainability',
    ]);
    expect(areas[0]!.findAll('label').map((l) => l.text())).toEqual([
      'Valuing sustainability',
      'Supporting fairness',
    ]);
    expect(areas[1]!.findAll('label').map((l) => l.text())).toEqual(['Systems thinking']);
    // Areas are group labels, not checkboxes; the obsolete term is not offered.
    expect(set.findAll('input[type="checkbox"]')).toHaveLength(3);
    expect(set.text()).not.toContain('Old competence');
    const described = box(w, '1.1').attributes('aria-describedby')!;
    expect(w.find(`[id="${described}"]`).text()).toBe('Reflect on personal values.');
    expect(box(w, '1.2').attributes('aria-describedby')).toBeUndefined();
    expect(await axeViolations(w.html())).toEqual([]);
  });

  it('lists the terms of a flat framework directly', async () => {
    const flat = competenceFramework({
      key: 'flat',
      title: { en: 'Flat' },
      terms: [
        {
          code: 'a',
          kind: 'competence',
          assignable: true,
          parents: [],
          uri: null,
          label: { en: 'Alpha' },
          description: null,
          status: 'active',
        },
      ],
    });
    const w = await mountEditor({ reference: reference({ competence_frameworks: [flat] }) });
    await goTo(w, 'Competences');
    expect(w.find('fieldset[data-framework="flat"] fieldset[data-area]').exists()).toBe(false);
    expect(w.find('[id="course-competences-flat-a"]').exists()).toBe(true);
  });

  it('shows an obsolete tag of the course ticked with a badge and a note, removable and re-tickable', async () => {
    const w = await mountEditor({
      course: course({
        competences: [
          courseTag('1.1', 'Valuing sustainability'),
          courseTag('2.9', 'Old competence', 'obsolete'),
        ],
      }),
    });
    await goTo(w, 'Competences');
    const old = box(w, '2.9');
    expect(old.element.checked).toBe(true);
    const item = old.element.closest('li')!;
    expect(item.textContent).toContain('Obsolete');
    expect(item.textContent).toContain('you can remove this tag');
    expect(box(w, '1.1').element.checked).toBe(true);
    await old.setValue(false);
    expect(box(w, '2.9').element.checked).toBe(false);
    // Still offered until the form is saved.
    await box(w, '2.9').setValue(true);
    expect(box(w, '2.9').element.checked).toBe(true);
    expect(await axeViolations(w.html())).toEqual([]);
  });
});

describe('payloads', () => {
  it('replaces the tags with the ticked ones on save, and an empty list removes them', async () => {
    serve({ [PUT]: ok(course()) });
    const w = await mountEditor({
      course: course({ competences: [courseTag('1.1', 'Valuing sustainability')] }),
    });
    await goTo(w, 'Competences');
    await box(w, '2.1').setValue(true);
    await save(w);
    expect(callsTo(PUT)[0]!.body).toMatchObject({
      competences: ['greencomp:1.1', 'greencomp:2.1'],
    });
    await box(w, '1.1').setValue(false);
    await box(w, '2.1').setValue(false);
    await save(w);
    expect(callsTo(PUT)[1]!.body).toMatchObject({ competences: [] });
  });

  it('sends competences when creating', async () => {
    serve({ [POST]: ok(course(), 201) });
    const w = await mountEditor({ course: null });
    const form = courseFormFromCourse(course(), null);
    form.competences = ['greencomp:1.2', 'other:x'];
    expect(
      courseInputFromForm(form, reference({ competence_frameworks: [competenceFramework()] })),
    ).toHaveProperty('competences', ['greencomp:1.2']);
    expect(courseInputFromForm(form)).not.toHaveProperty('competences');
    expect(stepButtons(w)).toHaveLength(5);
  });

  it('lists the selected labels per framework on the review step, or None', async () => {
    const w = await mountEditor({
      course: course({ competences: [courseTag('1.1', 'Valuing sustainability')] }),
    });
    await goTo(w, 'Review');
    const dd = (w: Wrapper) =>
      w.findAll('dt').find((d) => d.text() === 'Competences')!.element.nextElementSibling!
        .textContent;
    expect(dd(w)).toBe('GreenComp: Valuing sustainability');
    await goTo(w, 'Competences');
    await box(w, '1.1').setValue(false);
    await goTo(w, 'Review');
    expect(dd(w)).toBe('None');
  });
});

describe('overrides mode', () => {
  const harvested = () =>
    reference({
      competence_frameworks: [competenceFramework()],
      form_mode: 'overrides',
      authoritative_channel: 'oeapi',
    });

  it('wraps the picker in an override field and sends set.competences', async () => {
    serve({ [OVERRIDES]: ok(course()) });
    const w = await mountEditor({
      reference: harvested(),
      course: course({ source_channel: 'oeapi', competences: [] }),
    });
    await goTo(w, 'Competences');
    expect(w.find('#course-competences-source').text()).toContain('None');
    expect(box(w, '1.1').element.closest('fieldset[disabled]')).not.toBeNull();
    await w.find('#course-competences-override').setValue(true);
    await box(w, '1.1').setValue(true);
    await save(w, 'Save overrides');
    expect(callsTo(OVERRIDES)[0]!.body).toEqual({
      set: { competences: ['greencomp:1.1'] },
      clear: [],
    });
  });

  it('clears a stored override', async () => {
    serve({ [OVERRIDES]: ok(course()) });
    const w = await mountEditor({
      reference: harvested(),
      course: course({
        source_channel: 'oeapi',
        competences: [courseTag('1.1', 'Valuing sustainability')],
        overrides: { competences: ['greencomp:1.1'] },
        override_meta: { competences: { by: 'x', at: '2026-10-10T10:00:00.000Z' } },
        source_values: { competences: [] },
      }),
    });
    await goTo(w, 'Competences');
    await w.find('#course-competences-override').setValue(false);
    await save(w, 'Save overrides');
    expect(callsTo(OVERRIDES)[0]!.body).toEqual({ set: {}, clear: ['competences'] });
  });

  it('maps server errors at /set/competences/<i>', async () => {
    serve({
      [OVERRIDES]: () => ({
        status: 422,
        body: validationProblem([
          { code: 'oecp.content.obsolete_competence', json_pointer: '/set/competences/0' },
        ]),
      }),
    });
    const w = await mountEditor({
      reference: harvested(),
      course: course({ source_channel: 'oeapi', competences: [] }),
    });
    await goTo(w, 'Competences');
    await w.find('#course-competences-override').setValue(true);
    await box(w, '2.1').setValue(true);
    await save(w, 'Save overrides');
    expect(w.find('fieldset[data-framework="greencomp"]').text()).toContain(
      'Systems thinking: This competence is obsolete',
    );
  });
});

describe('server errors', () => {
  const cases: [string, string][] = [
    ['oecp.content.unknown_competence', 'This competence is not in the framework.'],
    ['oecp.content.competence_not_assignable', 'This is an area of the framework'],
    ['oecp.content.obsolete_competence', 'obsolete in the current version'],
    ['oecp.content.competence_framework_disabled', 'framework is switched off'],
  ];
  it.each(cases)('maps %s to the framework group and the summary', async (code, message) => {
    serve({
      [PUT]: () => ({
        status: 422,
        body: validationProblem([{ code, json_pointer: '/competences/1' }]),
      }),
    });
    const w = await mountEditor({
      course: course({ competences: [courseTag('1.1', 'Valuing sustainability')] }),
    });
    await goTo(w, 'Competences');
    await box(w, '2.1').setValue(true);
    await goTo(w, 'Basics');
    await save(w);
    const summary = w.find('.admin-error-summary');
    expect(summary.text()).toContain('Competences (GreenComp)');
    expect(summary.text()).toContain(message);
    expect(summary.find('a').attributes('href')).toBe('#course-competences-greencomp');
    expect(w.find('.admin-steps__step--invalid').text()).toContain('Competences');
    await goTo(w, 'Competences');
    const group = w.find('fieldset[data-framework="greencomp"]');
    expect(group.find('.admin-field-error').text()).toContain('Systems thinking');
    expect(group.find('.admin-field-error').text()).toContain(message);
    expect(await axeViolations(w.html())).toEqual([]);
  });
});

describe('a framework that is searched (ESCO)', () => {
  const SEARCH = 'GET /api/public/v1/competences';
  const esco = competenceFramework({
    key: 'esco',
    title: { en: 'ESCO' },
    searched: true,
    terms: [],
  });
  const term = (code: string, label: string) => ({
    framework: 'esco',
    code,
    kind: 'skill',
    assignable: true,
    parents: [],
    uri: null,
    label: { en: label },
    description: { en: `About ${label}.` },
    status: 'active',
  });
  const own = { ...courseTag('teams', 'work in teams'), framework: 'esco' };
  const labels = (w: Wrapper) =>
    w
      .findAll('fieldset[data-framework="esco"] .admin-competences__term label')
      .map((l) => l.text());
  const open = async (items: object[], tags: object[] = [own]) => {
    serve({ [SEARCH]: ok({ items }), [PUT]: ok(course()) });
    const w = await mountEditor({
      reference: reference({ competence_frameworks: [esco] }),
      course: course({ competences: tags as never }),
    });
    await goTo(w, 'Competences');
    return w;
  };

  it('lists the tags of the course under a search box, with their descriptions', async () => {
    const w = await open([term('teams', 'work in teams')]);
    expect(labels(w)).toEqual(['work in teams']);
    expect(box(w, 'teams', 'esco').element.checked).toBe(true);
    expect(w.find('fieldset[data-framework="esco"]').text()).toContain('About work in teams.');
    expect(w.find('#course-competences-esco-search').attributes('role')).toBe('combobox');
    expect(await axeViolations(w.html())).toEqual([]);
  });

  it('adds the term chosen in the search, ticked and named in the review, and sends it', async () => {
    const w = await open([term('waste', 'manage waste')]);
    const input = w.find('#course-competences-esco-search');
    await input.setValue('waste');
    await new Promise((r) => setTimeout(r, 300));
    await flushPromises();
    await w.find('#course-competences-esco-search-option-0').trigger('click');
    expect(labels(w)).toContain('manage waste');
    expect(box(w, 'waste', 'esco').element.checked).toBe(true);
    await goTo(w, 'Review');
    expect(w.text()).toContain('ESCO: work in teams, manage waste');
    await save(w);
    expect(callsTo(PUT)[0]!.body).toMatchObject({ competences: ['esco:teams', 'esco:waste'] });
  });

  it('keeps the names of the tags when the search is not available', async () => {
    serve({ [SEARCH]: () => ({ status: 503, body: {} }) });
    const w = await mountEditor({
      reference: reference({ competence_frameworks: [esco] }),
      course: course({ competences: [own] as never }),
    });
    await goTo(w, 'Competences');
    expect(labels(w)).toEqual(['work in teams']);
  });

  it('says that nothing is chosen yet', async () => {
    const w = await open([], []);
    expect(w.find('fieldset[data-framework="esco"]').text()).toContain('No competence chosen yet.');
  });
});
