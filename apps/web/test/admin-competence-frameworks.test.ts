// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment nuxt
// Competence frameworks page (ADR-0019) and its dashboard entry: the loaded frameworks
// with their figures, the three switches and the order saved at once with a PATCH of
// the changed member, the last import report and the obsolete terms still in use,
// with useAuth mocked and the admin API answered by a fake `$fetch` (helpers/admin.ts).
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DashboardPage from '../app/pages/(admin)/admin/index.vue';
import FrameworksPage from '../app/pages/(admin)/admin/competence-frameworks.vue';
import { resetAdminReference } from '../app/composables/useAdminReference';
import type { AdminCompetenceFramework } from '../app/types/admin';
import {
  ALLIANCE_ID,
  createFakeFetch,
  type FakeRequest,
  fixtures,
  ORG_ID,
  problem,
  type Route,
} from './helpers/admin';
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

const auth = vi.hoisted(() => ({ signedIn: true, token: 'token-0', count: 0 }));
mockNuxtImport('useAuth', () => () => ({
  user: { value: null },
  isAuthenticated: {
    get value() {
      return auth.signedIn;
    },
  },
  accessToken: {
    get value() {
      return auth.signedIn ? auth.token : undefined;
    },
  },
  restoring: { value: false },
  login: async () => undefined,
  logout: async () => undefined,
  handleCallback: async () => '/en/admin',
  renewSession: async () => auth.signedIn,
  freshAccessToken: async () => (auth.signedIn ? auth.token : undefined),
  restoreSession: async () => false,
  handleSilentCallback: async () => undefined,
}));

const API = '/api/admin/v1';
const ME = `GET ${API}/me`;
const REFERENCE = 'GET /api/public/v1/reference';
const LIST = `GET ${API}/competence-frameworks`;
const PATCH = (key: string) => `PATCH ${API}/competence-frameworks/${key}`;

function framework(overrides: Partial<AdminCompetenceFramework> = {}): AdminCompetenceFramework {
  return {
    key: 'greencomp',
    version: '1.0',
    title: { en: 'GreenComp' },
    source_url: 'https://example.org/greencomp',
    licence: 'CC-BY-4.0',
    attribution: {
      text: { en: 'GreenComp, European Commission.' },
      licence_url: 'https://creativecommons.org/licenses/by/4.0/',
      changes: { en: 'Labels shortened.' },
    },
    enabled: false,
    filterable: false,
    show_as_tag: false,
    sort_order: 10,
    imported_at: '2026-12-01T09:00:00.000Z',
    scope: null,
    terms: { active: 16, assignable: 12, obsolete: 0 },
    coverage: { tagged_courses: 1, published_courses: 3 },
    shipped_version: '1.0',
    last_import_report: null,
    obsolete_in_use: [],
    ...overrides,
  };
}

const other = () =>
  framework({
    key: 'digcomp',
    title: { en: 'DigComp' },
    version: '2.2',
    shipped_version: '2.3',
    sort_order: 20,
    enabled: true,
    filterable: true,
    show_as_tag: true,
    terms: { active: 21, assignable: 21, obsolete: 2 },
    coverage: { tagged_courses: 0, published_courses: 0 },
  });

const ok =
  (body: unknown, status = 200): Route =>
  () => ({ status, body: structuredClone(body) });

let calls: FakeRequest[] = [];
function serve(routes: Record<string, Route>) {
  const fake = createFakeFetch({
    [ME]: ok({ ...fixtures.me(['alliance_admin'], ALLIANCE_ID), sub: 'self-sub' }),
    [REFERENCE]: ok(fixtures.reference),
    [LIST]: ok({ items: [framework(), other()] }),
    ...routes,
  });
  calls = fake.calls;
  net.fetch = fake.fetch;
}
const callsTo = (key: string) => calls.filter((c) => `${c.method} ${c.url}` === key);

beforeEach(() => {
  auth.signedIn = true;
  auth.token = `token-${++auth.count}`;
  resetAdminReference();
  serve({});
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

async function mountPage(
  component: unknown = FrameworksPage,
  route = '/en/admin/competence-frameworks',
) {
  const w = await mountSuspended(component as never, { route, attachTo: document.body });
  await flushPromises();
  return w;
}
type Wrapper = Awaited<ReturnType<typeof mountPage>>;
const row = (w: Wrapper, key: string) => w.find(`[data-framework="${key}"]`);
/** The `dl` of a framework as `{term: description}` (whitespace collapsed). */
const facts = (w: Wrapper, key: string) => {
  const dl = row(w, key).find('dl');
  const terms = dl.findAll('dt').map((dt) => dt.text());
  const values = dl.findAll('dd').map((dd) => dd.text().replace(/\s+/g, ' '));
  return Object.fromEntries(terms.map((term, i) => [term, values[i]]));
};
const switchOf = (w: Wrapper, key: string, name: string) =>
  row(w, key).find<HTMLInputElement>(`#fw-${key}-${name}`);

describe('competence frameworks page', () => {
  it('is for alliance administrators only and makes no request for others', async () => {
    serve({ [ME]: ok(fixtures.me(['partner_admin'])) });
    const w = await mountPage();
    expect(w.find('[role="alert"]').text()).toContain('alliance administrators');
    expect(callsTo(LIST)).toHaveLength(0);
    expect(w.find('[data-framework]').exists()).toBe(false);
  });

  it('explains what the page is for, who loads frameworks and the portal delay', async () => {
    const w = await mountPage();
    expect(w.find('h1').text()).toBe('Competence frameworks');
    const text = w.text();
    expect(text).toContain('import-competence-framework');
    expect(text).toContain('within about five minutes');
    expect(text).toContain("are not the alliance's course attributes");
  });

  it('shows the empty state when no framework is loaded', async () => {
    serve({ [LIST]: ok({ items: [] }) });
    const w = await mountPage();
    expect(w.find('[data-framework]').exists()).toBe(false);
    expect(w.text()).toContain('No competence framework is loaded yet');
    expect(w.text()).toContain('import-competence-framework');
    expect(await axeViolations(w.html())).toEqual([]);
  });

  it('lists the frameworks in the API order with their figures', async () => {
    const w = await mountPage();
    expect(w.findAll('[data-framework]').map((r) => r.attributes('data-framework'))).toEqual([
      'greencomp',
      'digcomp',
    ]);
    const first = row(w, 'greencomp');
    expect(first.find('h2').text()).toContain('GreenComp');
    expect(first.find('h2').text()).toContain('(greencomp)');
    const f = facts(w, 'greencomp');
    expect(f['Version']).toContain('1.0');
    expect(f['Licence']).toBe('CC-BY-4.0');
    expect(f['Terms']).toBe('16 active, 12 of them assignable');
    expect(f['Coverage']).toContain('1 of 3 published courses tagged (33 %)');
    expect(first.text()).toContain('A filter with few tagged courses misleads visitors');
    // No newer version shipped for the first one.
    expect(first.find('.admin-badge').exists()).toBe(false);

    const f2 = facts(w, 'digcomp');
    expect(f2['Terms']).toBe('21 active, 21 of them assignable, 2 obsolete');
    // No published course: a dash, not a percentage.
    expect(f2['Coverage']).toMatch(/^—/);
    expect(f2['Coverage']).not.toContain('%');
  });

  it('rounds the coverage percentage to a whole number', async () => {
    serve({
      [LIST]: ok({
        items: [framework({ coverage: { tagged_courses: 2, published_courses: 3 } })],
      }),
    });
    const w = await mountPage();
    expect(row(w, 'greencomp').text()).toContain('2 of 3 published courses tagged (67 %)');
  });

  it('warns when the release ships a different version than the loaded one', async () => {
    const w = await mountPage();
    const badge = row(w, 'digcomp').find('.admin-badge--warn');
    expect(badge.text()).toBe('Version 2.3 available');
    expect(row(w, 'digcomp').text()).toContain(
      'This release ships version 2.3 of the framework. Ask the operator to import it',
    );
  });

  it('shows the attribution with its licence and source links', async () => {
    const w = await mountPage();
    const attribution = row(w, 'greencomp').find('.admin-framework__attribution');
    expect(attribution.text()).toContain('GreenComp, European Commission.');
    expect(attribution.text()).toContain('Labels shortened.');
    const links = attribution.findAll('a').map((a) => [a.text(), a.attributes('href')]);
    expect(links).toEqual([
      ['CC-BY-4.0', 'https://creativecommons.org/licenses/by/4.0/'],
      ['Source', 'https://example.org/greencomp'],
    ]);
  });

  it('renders the switches as named native checkboxes reflecting the state', async () => {
    const w = await mountPage();
    const enabled = switchOf(w, 'greencomp', 'enabled');
    expect(enabled.attributes('type')).toBe('checkbox');
    expect(enabled.attributes('role')).toBe('switch');
    expect(enabled.attributes('aria-label')).toBe('Enabled: GreenComp');
    expect(switchOf(w, 'greencomp', 'filterable').attributes('aria-label')).toBe(
      'Offered as filter: GreenComp',
    );
    expect(switchOf(w, 'greencomp', 'show_as_tag').attributes('aria-label')).toBe(
      'Shown as tag: GreenComp',
    );
    expect(enabled.element.checked).toBe(false);
    expect(switchOf(w, 'digcomp', 'filterable').element.checked).toBe(true);
    // The state is written as text too, not only drawn.
    expect(row(w, 'greencomp').find('.admin-switch__state').text()).toBe('Off');
    expect(row(w, 'digcomp').find('.admin-switch__state').text()).toBe('On');
    expect(row(w, 'greencomp').find('label[for="fw-greencomp-enabled"]').text()).toContain(
      'Enabled',
    );
  });

  it('turns Enabled on with a PATCH of that member only, announces and shows the answer', async () => {
    serve({
      [PATCH('greencomp')]: ok(framework({ enabled: true })),
    });
    const w = await mountPage();
    await switchOf(w, 'greencomp', 'enabled').setValue(true);
    await flushPromises();
    const patches = callsTo(PATCH('greencomp'));
    expect(patches).toHaveLength(1);
    expect(patches[0]!.body).toEqual({ enabled: true });
    expect(patches[0]!.headers).toEqual({ authorization: `Bearer ${auth.token}` });
    expect(switchOf(w, 'greencomp', 'enabled').element.checked).toBe(true);
    expect(w.find('.admin-toast').attributes('role')).toBe('status');
    expect(w.find('.admin-toast').text()).toContain('GreenComp saved. Enabled: On.');
    expect(w.find('.admin-toast').text()).toContain('Offered as filter: Off');
    expect(switchOf(w, 'greencomp', 'enabled').element.disabled).toBe(false);
  });

  it('shows what the API implies: a filter turns Enabled on, disabling turns both off', async () => {
    let body: unknown;
    serve({
      [PATCH('greencomp')]: (request) => {
        body = request.body;
        return { status: 200, body: framework({ enabled: true, filterable: true }) };
      },
      [PATCH('digcomp')]: () => ({
        status: 200,
        body: { ...other(), enabled: false, filterable: false, show_as_tag: false },
      }),
    });
    const w = await mountPage();
    await switchOf(w, 'greencomp', 'filterable').setValue(true);
    await flushPromises();
    expect(body).toEqual({ filterable: true });
    expect(switchOf(w, 'greencomp', 'enabled').element.checked).toBe(true);
    expect(switchOf(w, 'greencomp', 'filterable').element.checked).toBe(true);
    expect(switchOf(w, 'greencomp', 'show_as_tag').element.checked).toBe(false);

    await switchOf(w, 'digcomp', 'enabled').setValue(false);
    await flushPromises();
    expect(callsTo(PATCH('digcomp'))[0]!.body).toEqual({ enabled: false });
    expect(switchOf(w, 'digcomp', 'enabled').element.checked).toBe(false);
    expect(switchOf(w, 'digcomp', 'filterable').element.checked).toBe(false);
    expect(switchOf(w, 'digcomp', 'show_as_tag').element.checked).toBe(false);
  });

  it('sends show_as_tag alone when the tag switch changes', async () => {
    serve({ [PATCH('greencomp')]: ok(framework({ enabled: true, show_as_tag: true })) });
    const w = await mountPage();
    await switchOf(w, 'greencomp', 'show_as_tag').setValue(true);
    await flushPromises();
    expect(callsTo(PATCH('greencomp'))[0]!.body).toEqual({ show_as_tag: true });
    expect(switchOf(w, 'greencomp', 'enabled').element.checked).toBe(true);
  });

  it('disables the controls of the row while saving', async () => {
    let release: (() => void) | undefined;
    serve({
      [PATCH('greencomp')]: () =>
        new Promise((resolve) => {
          release = () => resolve({ status: 200, body: framework({ enabled: true }) });
        }),
    });
    const w = await mountPage();
    await switchOf(w, 'greencomp', 'enabled').setValue(true);
    await flushPromises();
    expect(row(w, 'greencomp').find('fieldset').attributes('disabled')).toBeDefined();
    // The other framework stays operable.
    expect(row(w, 'digcomp').find('fieldset').attributes('disabled')).toBeUndefined();
    release!();
    await flushPromises();
    expect(row(w, 'greencomp').find('fieldset').attributes('disabled')).toBeUndefined();
  });

  it('restores the switch and shows the problem when the save fails', async () => {
    serve({
      [PATCH('greencomp')]: () => ({
        status: 404,
        body: problem(404, 'oecp.request.not_found'),
      }),
    });
    const w = await mountPage();
    await switchOf(w, 'greencomp', 'enabled').setValue(true);
    await flushPromises();
    expect(switchOf(w, 'greencomp', 'enabled').element.checked).toBe(false);
    const alert = row(w, 'greencomp').find('[role="alert"]');
    expect(alert.text()).toContain('GreenComp could not be saved');
    expect(alert.text()).toContain('oecp.request.not_found');
    expect(w.find('.admin-toast').text()).toBe('');
    // The other rows are untouched.
    expect(row(w, 'digcomp').find('[role="alert"]').exists()).toBe(false);
    expect(await axeViolations(w.html())).toEqual([]);
  });

  it('saves the display order on change, and re-sorts the rows', async () => {
    serve({ [PATCH('greencomp')]: ok(framework({ sort_order: 30 })) });
    const w = await mountPage();
    const input = row(w, 'greencomp').find<HTMLInputElement>('#fw-greencomp-order');
    expect(input.attributes('type')).toBe('number');
    expect(input.element.value).toBe('10');
    await input.setValue('30');
    await flushPromises();
    expect(callsTo(PATCH('greencomp'))[0]!.body).toEqual({ sort_order: 30 });
    expect(w.findAll('[data-framework]').map((r) => r.attributes('data-framework'))).toEqual([
      'digcomp',
      'greencomp',
    ]);
    expect(w.find('.admin-toast').text()).toContain('Display order: 30');
  });

  it('does not send an unchanged or invalid order', async () => {
    const w = await mountPage();
    const input = row(w, 'greencomp').find<HTMLInputElement>('#fw-greencomp-order');
    await input.setValue('10');
    await input.setValue('99999');
    await flushPromises();
    expect(callsTo(PATCH('greencomp'))).toHaveLength(0);
    expect(row(w, 'greencomp').text()).toContain('Enter a whole number from -32768 to 32767.');
    expect(input.attributes('aria-invalid')).toBe('true');
  });

  it('shows the report of the last import inside a details element', async () => {
    serve({
      [LIST]: ok({
        items: [
          framework({
            version: '1.1',
            terms: { active: 16, assignable: 12, obsolete: 1 },
            last_import_report: {
              key: 'greencomp',
              version: '1.1',
              previous_version: '1.0',
              created: 3,
              updated: 2,
              unchanged: 11,
              obsoleted: [
                {
                  code: '2.9',
                  label: { en: 'Old competence' },
                  replaced_by: ['2.2', '2.3'],
                  courses: 4,
                },
                { code: '3.1', label: { en: 'Gone' }, replaced_by: [], courses: 0 },
              ],
              reactivated: ['1.3'],
            },
          }),
          other(),
        ],
      }),
    });
    const w = await mountPage();
    const details = row(w, 'greencomp').find('details');
    expect(details.find('summary').text()).toBe('Last import: version 1.0 to 1.1');
    const text = details.text().replace(/\s+/g, ' ');
    expect(text).toContain('3 created');
    expect(text).toContain('2 updated');
    expect(text).toContain('11 unchanged');
    expect(text).toContain('2.9 Old competence (replaced by 2.2, 2.3; 4 courses)');
    expect(text).toContain('3.1 Gone (no replacement named; no courses)');
    expect(text).toContain('Terms that came back: 1.3.');
    // A framework without a report has no details.
    expect(row(w, 'digcomp').find('details').exists()).toBe(false);
  });

  it('lists the obsolete terms still in use with links to the courses and "and N more"', async () => {
    const courseId = '7c1d2e3f-0000-4000-8000-000000000001';
    serve({
      [LIST]: ok({
        items: [
          framework({
            terms: { active: 16, assignable: 12, obsolete: 1 },
            obsolete_in_use: [
              {
                code: '2.9',
                label: { en: 'Old competence' },
                replaced_by: ['2.2'],
                course_count: 22,
                courses: [
                  {
                    id: courseId,
                    ext_id: 'MATH-101',
                    organization_id: ORG_ID,
                    organization_slug: 'urv',
                    title: 'Applied statistics',
                  },
                  {
                    id: '7c1d2e3f-0000-4000-8000-000000000002',
                    ext_id: 'UNTITLED-1',
                    organization_id: ORG_ID,
                    organization_slug: 'urv',
                    title: null,
                  },
                ],
              },
            ],
          }),
        ],
      }),
    });
    const w = await mountPage();
    const block = row(w, 'greencomp').find('.admin-framework__obsolete');
    expect(block.find('h3').text()).toBe('Obsolete terms still in use');
    expect(block.text()).toContain('Tags are never replaced automatically');
    expect(block.text().replace(/\s+/g, ' ')).toContain(
      '2.9 Old competence (replaced by 2.2; 22 courses)',
    );
    const links = block.findAll('a').map((a) => [a.text(), a.attributes('href')]);
    expect(links).toEqual([
      ['Applied statistics', `/en/admin/courses/${courseId}`],
      ['UNTITLED-1', '/en/admin/courses/7c1d2e3f-0000-4000-8000-000000000002'],
    ]);
    expect(block.text()).toContain('and 20 more');
    expect(await axeViolations(w.html())).toEqual([]);
  });

  it('has no "more" line when every course is listed, and no block without terms in use', async () => {
    const w = await mountPage();
    expect(w.find('.admin-framework__obsolete').exists()).toBe(false);
    expect(w.text()).not.toContain('and 0 more');
  });

  it('says so when the same version was imported again', async () => {
    serve({
      [LIST]: ok({
        items: [
          framework({
            last_import_report: {
              key: 'greencomp',
              version: '1.0',
              previous_version: '1.0',
              created: 0,
              updated: 0,
              unchanged: 16,
              obsoleted: [],
              reactivated: [],
            },
          }),
        ],
      }),
    });
    const w = await mountPage();
    expect(row(w, 'greencomp').find('summary').text()).toBe(
      'Last import: version 1.0 (the same version, imported again)',
    );
  });

  it('is free of axe violations once loaded', async () => {
    serve({
      [LIST]: ok({
        items: [
          framework({
            last_import_report: {
              key: 'greencomp',
              version: '1.0',
              previous_version: null,
              created: 16,
              updated: 0,
              unchanged: 0,
              obsoleted: [],
              reactivated: [],
            },
          }),
          other(),
        ],
      }),
    });
    const w = await mountPage();
    expect(row(w, 'greencomp').find('summary').text()).toBe(
      'Last import: version 1.0 (first import)',
    );
    expect(await axeViolations(w.html())).toEqual([]);
  });
});

describe('ESCO', () => {
  const esco = (over: Partial<AdminCompetenceFramework> = {}) =>
    framework({
      key: 'esco',
      title: { en: 'ESCO' },
      version: '1.2.1',
      shipped_version: null,
      enabled: true,
      sort_order: 30,
      scope: { collections: ['digcomp', 'digital'], languages: ['en', 'es'] },
      ...over,
    });
  const warning = (w: Wrapper, key: string) =>
    row(w, key).find('[data-testid="framework-overlap"]');

  it('shows the part that is loaded and warns on both frameworks when they overlap', async () => {
    serve({ [LIST]: ok({ items: [framework(), other(), esco()] }) });
    const w = await mountPage();
    expect(facts(w, 'esco')['Loaded part']).toBe(
      'Collections: DigComp, digital skills. Languages: en, es.',
    );
    expect(facts(w, 'digcomp')).not.toHaveProperty('Loaded part');
    expect(warning(w, 'esco').text()).toContain('ESCO and DigComp are both enabled');
    expect(warning(w, 'digcomp').text()).toContain('DigComp and ESCO are both enabled');
    expect(warning(w, 'greencomp').exists()).toBe(false);
    expect(await axeViolations(w.html())).toEqual([]);
  });

  it('does not warn when one is off or the collection is not loaded', async () => {
    for (const item of [
      esco({ enabled: false }),
      esco({ scope: { collections: ['digital'], languages: ['en'] } }),
    ]) {
      serve({ [LIST]: ok({ items: [other(), item] }) });
      const w = await mountPage();
      expect(w.find('[data-testid="framework-overlap"]').exists()).toBe(false);
    }
  });

  it('says how many more terms a long import report leaves out', async () => {
    const report = {
      key: 'esco',
      version: '1.2.1',
      previous_version: '1.2.1',
      created: 0,
      updated: 0,
      unchanged: 5,
      obsoleted: [{ code: 'S1', label: { en: 'One' }, replaced_by: [], courses: 1 }],
      obsoleted_total: 700,
      reactivated: ['S2'],
      reactivated_total: 90,
    };
    serve({ [LIST]: ok({ items: [esco({ last_import_report: report })] }) });
    const w = await mountPage();
    expect(row(w, 'esco').text()).toContain('and 699 more that no course uses');
    expect(row(w, 'esco').text()).toContain('90 terms came back.');
  });
});

describe('dashboard entry', () => {
  it('links the page for alliance administrators', async () => {
    const w = await mountPage(DashboardPage, '/en/admin');
    const link = w.findAll('a').find((a) => a.text() === 'Competence frameworks');
    expect(link?.attributes('href')).toBe('/en/admin/competence-frameworks');
  });

  it('does not list it for partner administrators', async () => {
    serve({ [ME]: ok(fixtures.me(['partner_admin'])) });
    const w = await mountPage(DashboardPage, '/en/admin');
    expect(w.text()).not.toContain('Competence frameworks');
  });
});
