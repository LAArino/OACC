// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment nuxt
// Competence frameworks in the public portal (ADR-0019): filters, chips, cards,
// course page and attribution.
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import CatalogueFilters from '../app/components/CatalogueFilters.vue';
import CompetenceAttribution from '../app/components/CompetenceAttribution.vue';
import CourseCard from '../app/components/CourseCard.vue';
import FilterChips from '../app/components/FilterChips.vue';
import CoursePage from '../app/pages/(public)/courses/[id].vue';
import CataloguePage from '../app/pages/(public)/courses/index.vue';
import type {
  CompetenceFramework,
  CompetenceTag,
  CourseCard as CourseCardData,
  ReferenceData,
  SearchFacets,
} from '../app/types/catalogue';
import { emptySearchState, parseSearchState } from '../app/utils/catalogue';
import {
  axeViolations,
  COURSE_ID,
  fixtureHandler,
  fixtures,
  type Handler,
} from './helpers/catalogue';

const api = vi.hoisted(() => ({
  handler: undefined as undefined | ((url: string, options?: unknown) => Promise<unknown>),
  calls: [] as { url: string; options?: { query?: Record<string, unknown> } }[],
}));
mockNuxtImport(
  'useApi',
  () => () => (url: string, options?: { query?: Record<string, unknown> }) => {
    api.calls.push({ url, options });
    return api.handler!(url, options);
  },
);
const branding = vi.hoisted(() => ({}));
mockNuxtImport('useBrandingIndex', () => () => ({
  files: { value: [] as string[] },
  partnerLogo: () => undefined,
}));
void branding;

const reference = fixtures.reference as unknown as ReferenceData;
const facets = fixtures.search.facets as unknown as SearchFacets;
const frameworks = reference.competence_frameworks as CompetenceFramework[];
const card = (i: number) => fixtures.search.items[i] as unknown as CourseCardData;
const tag = (code: string, status: 'active' | 'obsolete' = 'active'): CompetenceTag => ({
  framework: 'greencomp',
  code,
  uri: null,
  label: { en: `Term ${code}` },
  status,
});

beforeEach(() => {
  api.calls.length = 0;
  api.handler = fixtureHandler() as Handler;
  clearNuxtData();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-14T10:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const mountFilters = (props: Record<string, unknown>) =>
  mountSuspended(CatalogueFilters, {
    props: { state: emptySearchState(), facets, reference, formId: 'catalogue-form', ...props },
  });

describe('competence filters', () => {
  it('renders the hierarchy of a filterable framework with counts, owned by the form', async () => {
    const w = await mountFilters({});
    const group = w.find('fieldset[data-framework="greencomp"]');
    expect(group.find('legend').text()).toBe('GreenComp');
    const inputs = group.findAll('input[name="competence"]');
    expect(inputs.map((i) => i.attributes('value'))).toEqual([
      'greencomp:1',
      'greencomp:1.1',
      'greencomp:1.2',
    ]);
    for (const input of inputs) expect(input.attributes('form')).toBe('catalogue-form');
    expect(w.find('label[for="filter-competence-greencomp_1"]').text()).toBe(
      'Embodying sustainability values (2), 2 courses',
    );
    expect(w.find('label[for="filter-competence-greencomp_1_2"]').text()).toBe(
      'Supporting fairness (1), 1 course',
    );
    // Narrower terms are in a nested list under their area.
    const nested = group.find('ul ul');
    expect(nested.findAll('input').map((i) => i.attributes('value'))).toEqual([
      'greencomp:1.1',
      'greencomp:1.2',
    ]);
    expect(nested.element.parentElement?.tagName).toBe('LI');
    // A term without courses (area 2) is not offered.
    expect(group.find('input[value="greencomp:2"]').exists()).toBe(false);
  });

  it('checks the selected references and keeps a selected term without results', async () => {
    const state = parseSearchState({ competence: ['greencomp:1.2', 'greencomp:2'] });
    const w = await mountFilters({ state });
    const checked = (value: string) =>
      (w.find(`input[value="${value}"]`).element as HTMLInputElement).checked;
    expect(checked('greencomp:1.2')).toBe(true);
    expect(checked('greencomp:1.1')).toBe(false);
    expect(checked('greencomp:2')).toBe(true);
    expect(w.find('label[for="filter-competence-greencomp_2"]').text()).toBe(
      'Embracing complexity in sustainability (0), no courses',
    );
    expect(w.find('h2').text()).toBe('Filters 2 active');
  });

  it('offers no group for a framework that is not filterable', async () => {
    const w = await mountFilters({});
    expect(w.findAll('fieldset legend').map((l) => l.text())).not.toContain('DigComp');
    expect(w.find('input[value^="digcomp:"]').exists()).toBe(false);
  });

  it('renders nothing for a framework no course is tagged with', async () => {
    const w = await mountFilters({ facets: { ...facets, competences: {} } });
    expect(w.find('fieldset[data-framework="greencomp"]').exists()).toBe(false);
    const empty = await mountFilters({ facets: { ...facets, competences: { greencomp: [] } } });
    expect(empty.find('fieldset[data-framework="greencomp"]').exists()).toBe(false);
  });

  it('lists every term without counts when the facets are unavailable', async () => {
    const w = await mountFilters({ facets: null });
    const group = w.find('fieldset[data-framework="greencomp"]');
    expect(group.findAll('input').map((i) => i.attributes('value'))).toEqual([
      'greencomp:1',
      'greencomp:1.1',
      'greencomp:1.2',
      'greencomp:2',
    ]);
    expect(w.find('label[for="filter-competence-greencomp_1_1"]').text()).toBe(
      'Valuing sustainability',
    );
  });

  it('has no axe violations, with the attribution', async () => {
    const w = await mountFilters({ state: parseSearchState({ competence: 'greencomp:1.1' }) });
    expect(await axeViolations(w.html())).toEqual([]);
  });

  it('closes the panel with the attribution of the frameworks shown', async () => {
    const w = await mountFilters({});
    const details = w.find('details.competence-attribution');
    expect(details.find('summary').text()).toBe('About the competence frameworks');
    expect(details.findAll('li').map((li) => li.attributes('data-framework'))).toEqual([
      'greencomp',
    ]);
  });
});

describe('a framework that is searched (ESCO)', () => {
  const HASKELL = 'esco:000f1d3d-220f-4789-9c0a-cc742521fb02';
  const esco: CompetenceFramework = {
    ...frameworks[0]!,
    key: 'esco',
    title: { en: 'ESCO' },
    filterable: true,
    term_count: 13_000,
    terms: [],
  };
  const withEsco = { ...reference, competence_frameworks: [...frameworks, esco] };
  const item = (code: string, label: string, kind = 'skill') => ({
    framework: 'esco',
    code,
    kind,
    assignable: kind !== 'group',
    parents: [],
    uri: null,
    label: { en: label },
    description: null,
    status: 'active',
  });
  const escoFacets = {
    ...facets,
    competences: {
      ...facets.competences,
      esco: [{ value: 'teams', count: 3, label: { en: 'work in teams' } }],
    },
  };
  const serve = (terms: unknown[]) => {
    api.handler = fixtureHandler({
      '/api/public/v1/competences': async () => ({ items: terms }),
      '/api/public/v1/reference': async () => structuredClone(withEsco),
      '/api/public/v1/courses': async () => ({
        ...structuredClone(fixtures.search),
        facets: structuredClone(escoFacets),
      }),
    }) as Handler;
  };
  const searches = () => api.calls.filter((c) => c.url === '/api/public/v1/competences');
  async function type(w: { find: (s: string) => ReturnType<typeof w.find> }, text: string) {
    const input = w.find('#filter-competence-search-esco');
    await input.setValue(text);
    await new Promise((r) => setTimeout(r, 300));
    await nextTick();
    return input;
  }

  it('shows the search box over the most used terms, and the selected one with its name', async () => {
    const w = await mountFilters({
      reference: withEsco,
      facets: escoFacets,
      state: parseSearchState({ competence: HASKELL }),
      competenceTerms: [item(HASKELL.slice(5), 'Haskell', 'knowledge')],
    });
    const group = w.find('fieldset[data-framework="esco"]');
    expect(group.find('input[role="combobox"]').attributes('name')).toBeUndefined();
    expect(group.findAll('.competence-tree label').map((l) => l.text())).toEqual([
      'work in teams (3), 3 courses',
      'Haskell (0), no courses',
    ]);
    expect(await axeViolations(w.html())).toEqual([]);
  });

  it('keeps the box when no course in the results has a term of it', async () => {
    const w = await mountFilters({ reference: withEsco });
    expect(w.find('fieldset[data-framework="esco"] input[role="combobox"]').exists()).toBe(true);
  });

  it('searches the framework and emits the term chosen with the keyboard', async () => {
    serve([item('teams', 'work in teams'), item('S1.8', 'working with others', 'group')]);
    const w = await mountFilters({
      reference: withEsco,
      facets: escoFacets,
      state: parseSearchState({ competence: 'esco:teams' }),
    });
    const input = await type(w, 'work');
    expect(searches()[0]!.options!.query).toEqual({ q: 'work', framework: 'esco', limit: 20 });
    const box = w.find('fieldset[data-framework="esco"] .competence-search');
    // The one already chosen is not offered.
    expect(box.findAll('[role="option"]').map((o) => o.text())).toEqual([
      'working with othersGroup',
    ]);
    expect(input.attributes('aria-expanded')).toBe('true');
    await input.trigger('keydown', { key: 'ArrowDown' });
    expect(input.attributes('aria-activedescendant')).toBe(
      'filter-competence-search-esco-option-0',
    );
    await input.trigger('keydown', { key: 'Enter' });
    expect(w.emitted('addCompetence')).toEqual([['esco:S1.8']]);
    expect((input.element as HTMLInputElement).value).toBe('');
    expect(box.find('[role="status"]').text()).toBe('working with others added');
  });

  it('says when nothing matches and when the search fails', async () => {
    serve([]);
    const w = await mountFilters({ reference: withEsco });
    await type(w, 'zzz');
    expect(w.find('[data-testid="competence-search-message"]').text()).toBe(
      'No competence matches this text.',
    );
    api.handler = async () => {
      throw new Error('network');
    };
    await type(w, 'zzzz');
    expect(w.find('[data-testid="competence-search-message"]').text()).toContain('not available');
  });

  it('names the selected terms on the page: chip and filter', async () => {
    serve([item(HASKELL.slice(5), 'Haskell', 'knowledge')]);
    const w = await mountSuspended(CataloguePage, {
      route: `/en/courses?competence=${HASKELL}`,
    });
    await vi.waitFor(() =>
      expect(w.find('a.chip').attributes('aria-label')).toBe('Remove filter ESCO: Haskell'),
    );
    expect(searches()[0]!.options!.query).toEqual({ ref: [HASKELL] });
    expect(w.find(`input[name="competence"][value="${HASKELL}"]`).element).toMatchObject({
      checked: true,
    });
  });
});

describe('competence chips', () => {
  it('shows "framework: term" and removes only that value', async () => {
    const state = parseSearchState({ competence: ['greencomp:1.1', 'greencomp:1.2'], q: 'x' });
    const w = await mountSuspended(FilterChips, {
      props: { state, reference, listPath: '/en/courses' },
    });
    const chips = w.findAll('a.chip');
    expect(chips.map((c) => c.attributes('aria-label'))).toEqual([
      'Remove filter Search: x',
      'Remove filter GreenComp: Valuing sustainability',
      'Remove filter GreenComp: Supporting fairness',
    ]);
    const url = new URL(chips[1]!.attributes('href')!, 'http://x');
    expect(url.searchParams.getAll('competence')).toEqual(['greencomp:1.2']);
    expect(url.searchParams.get('q')).toBe('x');
  });

  it('falls back to the raw reference when the reference lacks the term', async () => {
    const state = parseSearchState({ competence: ['greencomp:9', 'other:1'] });
    const w = await mountSuspended(FilterChips, {
      props: { state, reference, listPath: '/en/courses' },
    });
    expect(w.findAll('a.chip').map((c) => c.find('span').text())).toEqual([
      'greencomp:9',
      'other:1',
    ]);
    const bare = await mountSuspended(FilterChips, { props: { state, listPath: '/en/courses' } });
    expect(bare.findAll('a.chip')).toHaveLength(2);
  });
});

describe('competence tags on the course card', () => {
  const withTags = (codes: string[]) =>
    ({ ...card(1), competences: codes.map((c) => tag(c)) }) as CourseCardData;

  it('shows the tags in a row of their own, after the attribute tags', async () => {
    const w = await mountSuspended(CourseCard, { props: { course: card(0), reference } });
    const list = w.find('ul.course-card__competences');
    expect(list.attributes('aria-label')).toBe('Competences');
    expect(list.findAll('li').map((li) => li.text())).toEqual([
      'Valuing sustainability',
      'Supporting fairness',
    ]);
    expect(list.find('a').exists()).toBe(false);
    expect(w.find('ul.course-card__tags').element.nextElementSibling).toBe(list.element);
    expect(w.find('ul.course-card__tags').text()).not.toContain('Valuing');
  });

  it('caps the tags at three followed by "+n"', async () => {
    const w = await mountSuspended(CourseCard, {
      props: { course: withTags(['1', '2', '3', '4', '5']), reference },
    });
    const items = w.findAll('ul.course-card__competences li');
    expect(items.map((li) => li.text())).toEqual([
      'Term 1',
      'Term 2',
      'Term 3',
      '+22 more competences',
    ]);
    expect(items[3]!.find('[aria-hidden="true"]').text()).toBe('+2');
    expect(items[3]!.find('.visually-hidden').text()).toBe('2 more competences');
    const exact = await mountSuspended(CourseCard, {
      props: { course: withTags(['1', '2', '3']), reference },
    });
    expect(exact.findAll('ul.course-card__competences li')).toHaveLength(3);
  });

  it('renders no list without tags, and keeps the attribute limit of four', async () => {
    const none = await mountSuspended(CourseCard, {
      props: { course: { ...card(1), competences: [] }, reference },
    });
    expect(none.find('ul.course-card__competences').exists()).toBe(false);
    const { competences: _c, ...old } = card(1);
    const older = await mountSuspended(CourseCard, {
      props: { course: old as CourseCardData, reference },
    });
    expect(older.find('ul.course-card__competences').exists()).toBe(false);
    const w = await mountSuspended(CourseCard, { props: { course: card(0), reference } });
    expect(w.findAll('ul.course-card__tags li')).toHaveLength(5);
  });

  it('has no axe violations', async () => {
    const w = await mountSuspended(CourseCard, { props: { course: card(0), reference } });
    expect(await axeViolations(w.html())).toEqual([]);
  });
});

describe('competence attribution', () => {
  it('names the work, links licence and source, and states the changes', async () => {
    const w = await mountSuspended(CompetenceAttribution, { props: { frameworks } });
    const item = w.find('li[data-framework="greencomp"]');
    expect(item.text()).toContain('GreenComp, the European sustainability competence framework');
    expect(item.text()).toContain('Labels transcribed from the official PDF.');
    expect(item.find('a[href="https://creativecommons.org/licenses/by/4.0/"]').text()).toBe(
      'CC-BY-4.0',
    );
    expect(item.findAll('a').map((a) => [a.text(), a.attributes('href')])).toContainEqual([
      'Source',
      frameworks[0]!.source_url,
    ]);
    expect(w.find('details').exists()).toBe(false);
  });

  it('shows the licence as text when there is no licence URL, and no changes note', async () => {
    const plain: CompetenceFramework = {
      ...frameworks[0]!,
      attribution: { ...frameworks[0]!.attribution, licence_url: null, changes: null },
    };
    const w = await mountSuspended(CompetenceAttribution, {
      props: { frameworks: [plain], collapsible: true },
    });
    expect(w.find('details').exists()).toBe(true);
    expect(w.findAll('a')).toHaveLength(1);
    expect(w.text()).toContain('Licence: CC-BY-4.0.');
    expect(w.text()).not.toContain('transcribed');
  });

  it('renders nothing without frameworks and has no axe violations', async () => {
    const empty = await mountSuspended(CompetenceAttribution, { props: { frameworks: [] } });
    expect(empty.find('.competence-attribution').exists()).toBe(false);
    const w = await mountSuspended(CompetenceAttribution, {
      props: { frameworks, collapsible: true },
    });
    expect(await axeViolations(w.html())).toEqual([]);
  });
});

describe('catalogue page', () => {
  it('sends competence filters, restricted to the reference, and shows attribution', async () => {
    const w = await mountSuspended(CataloguePage, {
      route: '/en/courses?competence=greencomp:1.1&competence=greencomp:9.9&competence=nope:1',
    });
    const search = api.calls.filter((c) => c.url === '/api/public/v1/courses');
    expect(search.at(-1)!.options?.query).toEqual({ competence: ['greencomp:1.1'] });
    expect(w.find('input[value="greencomp:1.1"]').attributes('checked')).toBeDefined();
    expect(w.find('a.chip').text()).toContain('GreenComp: Valuing sustainability');
    expect(w.find('.filters details.competence-attribution').exists()).toBe(true);
    expect(w.findAll('.course-card__competences').length).toBeGreaterThan(0);
    expect(await axeViolations(w.html())).toEqual([]);
  });

  it('keeps the references while the reference is unavailable', async () => {
    api.handler = fixtureHandler({
      '/api/public/v1/reference': async () => {
        throw new Error('down');
      },
    }) as Handler;
    await mountSuspended(CataloguePage, { route: '/en/courses?competence=greencomp:1.1' });
    const search = api.calls.filter((c) => c.url === '/api/public/v1/courses');
    expect(search.at(-1)!.options?.query).toEqual({ competence: ['greencomp:1.1'] });
  });
});

describe('course page competences', () => {
  const path = `/en/courses/${COURSE_ID}`;

  it('groups the tags by framework; active ones link to the filtered catalogue', async () => {
    const w = await mountSuspended(CoursePage, { route: path });
    const section = w.find('section.course__competences');
    expect(section.find('h2').text()).toBe('Competences');
    expect(section.findAll('h3').map((h) => h.text())).toEqual(['GreenComp']);
    const items = section.findAll('ul.tag-list li');
    expect(items.map((li) => li.text())).toEqual([
      'Valuing sustainability',
      'Retired competence (no longer in the current version of the framework)',
    ]);
    const link = items[0]!.find('a');
    expect(link.attributes('href')).toBe('/en/courses?competence=greencomp%3A1.1');
    expect(items[1]!.find('a').exists()).toBe(false);
    // Attribution closes the section, as plain small print.
    expect(section.find('.competence-attribution li[data-framework="greencomp"]').exists()).toBe(
      true,
    );
    expect(section.find('details').exists()).toBe(false);
    expect(section.find('.competence-attribution').element).toBe(section.element.lastElementChild);
    expect(await axeViolations(w.html())).toEqual([]);
  });

  it('shows nothing when the framework is not shown as tag, or the reference is down', async () => {
    const hidden = structuredClone(fixtures.reference) as unknown as ReferenceData;
    hidden.competence_frameworks![0]!.show_as_tag = false;
    api.handler = fixtureHandler({ '/api/public/v1/reference': async () => hidden }) as Handler;
    expect(
      (await mountSuspended(CoursePage, { route: path })).find('.course__competences').exists(),
    ).toBe(false);
    clearNuxtData();
    api.handler = fixtureHandler({
      '/api/public/v1/reference': async () => {
        throw new Error('down');
      },
    }) as Handler;
    expect(
      (await mountSuspended(CoursePage, { route: path })).find('.course__competences').exists(),
    ).toBe(false);
  });

  it('shows no section for a course without tags', async () => {
    api.handler = fixtureHandler({
      [`/api/public/v1/courses/${encodeURIComponent(COURSE_ID)}`]: async () => ({
        ...structuredClone(fixtures.course),
        competences: undefined,
      }),
    }) as Handler;
    const w = await mountSuspended(CoursePage, { route: path });
    expect(w.find('.course__competences').exists()).toBe(false);
  });
});
