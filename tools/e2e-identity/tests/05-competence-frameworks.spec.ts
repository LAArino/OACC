// SPDX-FileCopyrightText: 2026 Lluís Alfons Ariño
// SPDX-License-Identifier: EUPL-1.2
/**
 * Competence frameworks (ADR-0019, phase 1): the framework is loaded with the
 * operator command, the alliance admin switches it on as filter and tag in the
 * browser, tags a course in the course wizard, and a visitor without a session
 * finds the course through the competence filter, sees the tag on the card and
 * the competences with their attribution on the course page.
 *
 * The test needs no particular organization: it takes the first partner whose
 * form writes records and loads the framework itself, so it runs against the
 * default seed (CI) and against a stack that already has one. It leaves the
 * framework switches as it found them and takes its course out of the catalogue
 * (tags removed, withdrawn, deleted).
 */
import { expect, request, test, type APIRequestContext } from '@playwright/test';
import { adminApi } from '../lib/api';
import { PORTAL, RUN_ID } from '../lib/config';
import { allianceSession, allianceToken, apiCli, newContext } from '../lib/local-account';
import { decodeJwt } from '../lib/util';

interface Switches {
  enabled: boolean;
  filterable: boolean;
  show_as_tag: boolean;
}
interface Framework extends Switches {
  key: string;
  version: string;
}
interface PublicFramework {
  key: string;
  attribution: { text?: Record<string, string>; licence_url?: string | null };
  licence?: string;
}
interface AdminCourseBody {
  id: string;
  competences?: { framework?: string; code?: string; ref?: string }[] | string[];
  offerings: { id: string }[];
}

const FRAMEWORK = 'greencomp';
const TITLE = `E2E competence course ${RUN_ID}`;
const EXT_ID = `e2e-comp-${RUN_ID}`;

const refs = (competences: AdminCourseBody['competences']): string[] =>
  ((competences ?? []) as (string | { framework?: string; code?: string; ref?: string })[])
    .map((c) => (typeof c === 'string' ? c : (c.ref ?? `${c.framework}:${c.code}`)))
    .sort();

/** A fresh anonymous reference read: no HTTP cache is shared between request contexts. */
async function publicGet<T>(rq: APIRequestContext, path: string): Promise<T> {
  const res = await rq.get(`${PORTAL}/api/public/v1${path}`);
  expect(res.status(), `GET ${path}`).toBe(200);
  return (await res.json()) as T;
}

test('GreenComp: load, switch on, tag a course in the wizard, find it as a visitor', async ({
  browser,
}) => {
  test.setTimeout(10 * 60 * 1000);

  // 1. Operator side: the framework is loaded (idempotent when it already is).
  const load = await apiCli([
    'import-competence-framework',
    '--file',
    'db/frameworks/greencomp.json',
  ]);
  expect(load.code, load.stderr.slice(-600)).toBe(0);

  // A partner whose form writes records (not an OEAPI-harvested one).
  const anon = await request.newContext({ ignoreHTTPSErrors: true });
  const reference = await publicGet<{
    organizations: { id: string; slug: string; is_partner?: boolean }[];
  }>(anon, '/reference');
  const { context, page, api } = await allianceSession(browser);
  const bearer = async () => {
    const watched = api.token;
    if (watched && decodeJwt(watched).exp * 1000 - Date.now() > 20000) return watched;
    return allianceToken(browser);
  };

  let switches: Switches | undefined;
  let courseId: string | undefined;
  let offeringId: string | undefined;
  let courseBody: Record<string, unknown> | undefined;
  try {
    let org: { id: string; slug: string } | undefined;
    let deliveryMode = 'online';
    for (const candidate of reference.organizations.filter((o) => o.is_partner)) {
      const ref = await adminApi<{ form_mode: string; delivery_modes: { code: string }[] }>(
        await bearer(),
        'GET',
        `/organizations/${candidate.id}/reference`,
      );
      if (ref.status === 200 && ref.body.form_mode === 'write') {
        org = candidate;
        deliveryMode = ref.body.delivery_modes[0]?.code ?? deliveryMode;
        break;
      }
    }
    expect(org, 'a partner organization whose form mode is "write"').toBeTruthy();
    const orgId = org!.id;

    // 2. The framework page: remember the switches, start from "all off", switch on in the browser.
    const listed = await adminApi<{ items: Framework[] }>(
      await bearer(),
      'GET',
      '/competence-frameworks',
    );
    expect(listed.status, JSON.stringify(listed.body)).toBe(200);
    const before = listed.body.items.find((f) => f.key === FRAMEWORK);
    expect(before, 'GreenComp is loaded').toBeTruthy();
    switches = {
      enabled: before!.enabled,
      filterable: before!.filterable,
      show_as_tag: before!.show_as_tag,
    };
    const off = await adminApi(await bearer(), 'PATCH', `/competence-frameworks/${FRAMEWORK}`, {
      enabled: false,
    });
    expect(off.status).toBe(200);

    await page.goto(`${PORTAL}/en/admin`, { waitUntil: 'networkidle' });
    await page.getByRole('link', { name: /Competence frameworks/ }).click();
    await page.waitForURL(/\/en\/admin\/competence-frameworks/);
    const card = page.locator(`[data-framework="${FRAMEWORK}"]`);
    await expect(card.getByRole('heading', { name: /GreenComp/ })).toBeVisible();
    await expect(card).toContainText(before!.version);
    const enabled = card.getByRole('switch', { name: /^Enabled:/ });
    const filterable = card.getByRole('switch', { name: /^Offered as filter:/ });
    const asTag = card.getByRole('switch', { name: /^Shown as tag:/ });
    await expect(enabled).not.toBeChecked();

    const patched = page.waitForResponse(
      (r) =>
        r.url().includes(`/competence-frameworks/${FRAMEWORK}`) && r.request().method() === 'PATCH',
    );
    await asTag.check();
    expect((await patched).status()).toBe(200);
    await expect(asTag).toBeChecked();
    await expect(enabled).toBeChecked();
    const patchedFilter = page.waitForResponse(
      (r) =>
        r.url().includes(`/competence-frameworks/${FRAMEWORK}`) && r.request().method() === 'PATCH',
    );
    await filterable.check();
    expect((await patchedFilter).status()).toBe(200);
    await expect(filterable).toBeChecked();

    const after = await adminApi<{ items: Framework[] }>(
      await bearer(),
      'GET',
      '/competence-frameworks',
    );
    expect(after.body.items.find((f) => f.key === FRAMEWORK)).toMatchObject({
      enabled: true,
      filterable: true,
      show_as_tag: true,
    });

    // 3. A published course with one upcoming published offering, without competences.
    courseBody = {
      ext_id: EXT_ID,
      status: 'draft',
      kind: 'course',
      levels: ['master'],
      ects: 5,
      isced_codes: [{ code: '0613', is_primary: true }],
      contact_email: `course.${RUN_ID}@e2e.example`,
      instructors: ['E2E instructor'],
      texts: {
        en: {
          title: TITLE,
          abstract: 'A course the end-to-end suite tags with competences.',
          description: 'Created and removed by the end-to-end suite.',
          learning_outcomes: 'Tag a course with competences.',
          prerequisites: 'None.',
          assessment: 'None.',
        },
      },
    };
    const created = await adminApi<AdminCourseBody>(
      await bearer(),
      'POST',
      `/organizations/${orgId}/courses`,
      courseBody,
    );
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    courseId = created.body.id;
    const day = (offset: number) =>
      new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
    const offering = await adminApi<{ id: string }>(
      await bearer(),
      'POST',
      `/courses/${courseId}/offerings`,
      {
        ext_offering_id: `${EXT_ID}-o1`,
        status: 'published',
        start_date: day(120),
        end_date: day(180),
        enrol_start_date: day(10),
        application_deadline: day(90),
        teaching_languages: ['en'],
        delivery_modes: [deliveryMode],
      },
    );
    expect(offering.status, JSON.stringify(offering.body)).toBe(201);
    offeringId = offering.body.id;
    const published = await adminApi<AdminCourseBody>(
      await bearer(),
      'POST',
      `/courses/${courseId}/status`,
      { status: 'published' },
    );
    expect(published.status, JSON.stringify(published.body)).toBe(200);
    expect(refs(published.body.competences)).toEqual([]);

    // 4. The wizard has a Competences step: tick two competences and save.
    await page.goto(`${PORTAL}/en/admin/courses/${courseId}`, { waitUntil: 'networkidle' });
    await page
      .getByRole('navigation', { name: 'Course wizard steps' })
      .getByRole('button', { name: /Competences/ })
      .click();
    const picker = page.locator(`fieldset[data-framework="${FRAMEWORK}"]`);
    await expect(picker).toBeVisible();
    await picker.getByRole('checkbox', { name: 'Valuing sustainability', exact: true }).check();
    await picker.getByRole('checkbox', { name: 'Systems thinking', exact: true }).check();
    const saved = page.waitForResponse(
      (r) =>
        r.url().endsWith(`/api/admin/v1/courses/${courseId}`) && r.request().method() === 'PUT',
    );
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    expect((await saved).status()).toBe(200);
    await expect(page.getByText('Course saved.').first()).toBeVisible();
    const tagged = await adminApi<AdminCourseBody>(await bearer(), 'GET', `/courses/${courseId}`);
    expect(refs(tagged.body.competences)).toEqual(['greencomp:1.1', 'greencomp:2.1']);

    // 5. A visitor without a session (fresh context, no HTTP cache).
    const visitorReference = await publicGet<{
      competence_frameworks: PublicFramework[];
    }>(anon, `/reference?_=${RUN_ID}`);
    const publicFramework = visitorReference.competence_frameworks.find((f) => f.key === FRAMEWORK);
    expect(publicFramework, 'greencomp in the public reference').toBeTruthy();
    expect(publicFramework!.attribution.text?.en).toBeTruthy();
    const licenceUrl = publicFramework!.attribution.licence_url;
    expect(licenceUrl).toMatch(/^https:\/\//);

    const visitorContext = await newContext(browser);
    try {
      const visitor = await visitorContext.newPage();
      const cardOf = () => visitor.locator('article.course-card', { hasText: TITLE });
      for (const ref of ['greencomp:1.1', 'greencomp:1']) {
        await visitor.goto(`${PORTAL}/en/courses?competence=${encodeURIComponent(ref)}`, {
          waitUntil: 'networkidle',
        });
        await expect(cardOf(), `catalogue filtered by ${ref}`).toHaveCount(1);
      }
      // The filter group with the facet count, and the tag on the card.
      const group = visitor.locator(`fieldset[data-framework="${FRAMEWORK}"]`);
      await expect(group).toBeVisible();
      await expect(
        group.locator('label', { hasText: 'Valuing sustainability' }).first(),
      ).toContainText(/\(\d+\)/);
      const tagList = cardOf().locator('.course-card__competences');
      await expect(tagList).toContainText('Valuing sustainability');
      await expect(tagList).toContainText('Systems thinking');

      // A competence the course does not have does not list it.
      await visitor.goto(`${PORTAL}/en/courses?competence=greencomp:4.3`, {
        waitUntil: 'networkidle',
      });
      await expect(cardOf()).toHaveCount(0);

      // The course page: both tags, the 1.1 tag links to the filtered catalogue, attribution.
      await visitor.goto(`${PORTAL}/en/courses?competence=greencomp:1.1`, {
        waitUntil: 'networkidle',
      });
      await cardOf().getByRole('link', { name: TITLE }).click();
      await visitor.waitForURL(/\/en\/courses\/[^/?]+$/);
      const section = visitor.locator('section.course__competences');
      await expect(section.getByRole('heading', { name: 'Competences', level: 2 })).toBeVisible();
      const tag11 = section.getByRole('link', { name: 'Valuing sustainability' });
      await expect(tag11).toHaveAttribute('href', /competence=greencomp(:|%3A)1\.1/);
      await expect(section.getByText('Systems thinking')).toBeVisible();
      const credit = section.locator(`[data-framework="${FRAMEWORK}"]`);
      await expect(credit).toContainText(publicFramework!.attribution.text!.en!.slice(0, 40));
      await expect(credit.locator(`a[href="${licenceUrl}"]`)).toBeVisible();
      await tag11.click();
      await visitor.waitForURL(/\/en\/courses\?.*competence=/);
      await expect(cardOf()).toHaveCount(1);
    } finally {
      await visitorContext.close();
    }
  } finally {
    // 6. Clean-up, always: tags off, course out of the catalogue, switches back.
    const problems: string[] = [];
    const attempt = async (what: string, run: () => Promise<{ status: number }>, ok: number[]) => {
      try {
        const res = await run();
        if (!ok.includes(res.status)) problems.push(`${what}: HTTP ${res.status}`);
      } catch (error) {
        problems.push(`${what}: ${(error as Error).message}`);
      }
    };
    if (courseId && courseBody) {
      const id = courseId;
      await attempt(
        'remove the tags',
        async () =>
          adminApi(await bearer(), 'PUT', `/courses/${id}`, {
            ...courseBody,
            status: 'published',
            competences: [],
          }),
        [200],
      );
      if (offeringId) {
        const oid = offeringId;
        await attempt(
          'withdraw the offering',
          async () =>
            adminApi(await bearer(), 'POST', `/offerings/${oid}/status`, { status: 'withdrawn' }),
          [200],
        );
      }
      await attempt(
        'withdraw the course',
        async () =>
          adminApi(await bearer(), 'POST', `/courses/${id}/status`, { status: 'withdrawn' }),
        [200],
      );
      if (offeringId) {
        const oid = offeringId;
        await attempt(
          'delete the offering',
          async () => adminApi(await bearer(), 'DELETE', `/offerings/${oid}`),
          [204],
        );
      }
      await attempt(
        'delete the course',
        async () => adminApi(await bearer(), 'DELETE', `/courses/${id}`),
        [204],
      );
    }
    if (switches) {
      const original = switches;
      await attempt(
        'restore the framework switches',
        async () => {
          const token = await bearer();
          const off = await adminApi(token, 'PATCH', `/competence-frameworks/${FRAMEWORK}`, {
            enabled: false,
          });
          if (off.status !== 200 || !original.enabled) return off;
          return adminApi(token, 'PATCH', `/competence-frameworks/${FRAMEWORK}`, original);
        },
        [200],
      );
    }
    await context.close();
    await anon.dispose();
    expect(problems, 'clean-up').toEqual([]);
  }
});
