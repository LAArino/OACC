// SPDX-FileCopyrightText: 2026 Lluís Alfons Ariño
// SPDX-License-Identifier: EUPL-1.2
/**
 * ESCO (ADR-0019, phase 2): the operator loads a collection with `import-esco`, a
 * partner's course is tagged through the search box of the course wizard, and a
 * visitor without a session finds it through the search box of the portal's filter.
 *
 * On a stack without ESCO it loads the small sample of the API tests (13 skills);
 * where ESCO is already loaded the import is left out, because it would replace the
 * collections of that stack. It restores the switches and removes its course.
 */
import path from 'node:path';
import { expect, request, test } from '@playwright/test';
import { adminApi } from '../lib/api';
import { PORTAL, REPO, RUN_ID } from '../lib/config';
import { allianceSession, allianceToken, apiCli, newContext } from '../lib/local-account';
import { decodeJwt } from '../lib/util';

interface Framework {
  key: string;
  enabled: boolean;
  filterable: boolean;
  show_as_tag: boolean;
  scope: { collections: string[]; languages: string[] } | null;
}
interface Course {
  id: string;
  competences: { framework: string; code: string }[];
}

const SAMPLE = path.join(REPO, 'apps/api/test/fixtures/esco');
const TITLE = `E2E ESCO course ${RUN_ID}`;
const EXT_ID = `e2e-esco-${RUN_ID}`;
/** "computer programming", of the collection `digital`, and the group above it. */
const SKILL = { code: '21d2f96d-35f7-4e3f-9745-c533d2dd6e97', name: 'computer programming' };
const GROUP = { code: '0613', name: 'software and applications development and analysis' };

test('ESCO: import, tag a course by searching, find it by searching', async ({ browser }) => {
  test.setTimeout(10 * 60 * 1000);
  const { context, page, api } = await allianceSession(browser);
  const anon = await request.newContext({ ignoreHTTPSErrors: true });
  const bearer = async () => {
    const watched = api.token;
    if (watched && decodeJwt(watched).exp * 1000 - Date.now() > 20000) return watched;
    return allianceToken(browser);
  };
  const esco = async (): Promise<Framework | undefined> => {
    const res = await adminApi<{ items: Framework[] }>(
      await bearer(),
      'GET',
      '/competence-frameworks',
    );
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.items.find((f) => f.key === 'esco');
  };
  const switches = async (body: Partial<Framework>) =>
    adminApi(await bearer(), 'PATCH', '/competence-frameworks/esco', body);

  let before: Framework | undefined;
  let courseId: string | undefined;
  let offeringId: string | undefined;
  try {
    // 1. Operator side: trial run, then the import.
    if (!(await esco())) {
      const args = ['import-esco', '--dir', '/esco', '--esco-version', '1.2.0'];
      args.push('--collections', 'digital,digcomp', '--languages', 'en,es');
      const trial = await apiCli([...args, '--dry-run'], [`${SAMPLE}:/esco:ro`]);
      expect(trial.code, trial.stderr.slice(-600)).toBe(0);
      expect(trial.stdout).toContain('nothing written');
      expect(await esco()).toBeUndefined();
      const load = await apiCli(args, [`${SAMPLE}:/esco:ro`]);
      expect(load.code, load.stderr.slice(-600)).toBe(0);
    }
    before = await esco();
    expect(before?.scope?.collections.length, 'the collections loaded').toBeGreaterThan(0);
    const on = await switches({ filterable: true, show_as_tag: true });
    expect(on.status, JSON.stringify(on.body)).toBe(200);

    // 2. The admin page says which part of ESCO is loaded.
    await page.goto(`${PORTAL}/en/admin/competence-frameworks`, { waitUntil: 'networkidle' });
    await expect(page.locator('[data-framework="esco"]')).toContainText(/Collections: .*digital/);

    // 3. A published course of a partner whose form writes records.
    const reference = (await (await anon.get(`${PORTAL}/api/public/v1/reference`)).json()) as {
      organizations: { id: string; is_partner?: boolean }[];
    };
    let orgId: string | undefined;
    let deliveryMode = 'online';
    for (const org of reference.organizations.filter((o) => o.is_partner)) {
      const ref = await adminApi<{ form_mode: string; delivery_modes: { code: string }[] }>(
        await bearer(),
        'GET',
        `/organizations/${org.id}/reference`,
      );
      if (ref.status === 200 && ref.body.form_mode === 'write') {
        orgId = org.id;
        deliveryMode = ref.body.delivery_modes[0]?.code ?? deliveryMode;
        break;
      }
    }
    expect(orgId, 'a partner organization whose form mode is "write"').toBeTruthy();
    const created = await adminApi<Course>(
      await bearer(),
      'POST',
      `/organizations/${orgId}/courses`,
      {
        ext_id: EXT_ID,
        status: 'draft',
        kind: 'course',
        levels: ['master'],
        ects: 5,
        isced_codes: [{ code: '0613', is_primary: true }],
        contact_email: `esco.${RUN_ID}@e2e.example`,
        instructors: ['E2E instructor'],
        texts: {
          en: {
            title: TITLE,
            abstract: 'A course the end-to-end suite tags with ESCO skills.',
            description: 'Created and removed by the end-to-end suite.',
            learning_outcomes: 'Tag a course with a skill.',
            prerequisites: 'None.',
            assessment: 'None.',
          },
        },
      },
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
        application_deadline: day(90),
        teaching_languages: ['en'],
        delivery_modes: [deliveryMode],
      },
    );
    expect(offering.status, JSON.stringify(offering.body)).toBe(201);
    offeringId = offering.body.id;
    const published = await adminApi(await bearer(), 'POST', `/courses/${courseId}/status`, {
      status: 'published',
    });
    expect(published.status, JSON.stringify(published.body)).toBe(200);

    // 4. The wizard: type part of the name, choose the suggestion with the keyboard, save.
    await page.goto(`${PORTAL}/en/admin/courses/${courseId}`, { waitUntil: 'networkidle' });
    await page
      .getByRole('navigation', { name: 'Course wizard steps' })
      .getByRole('button', { name: /Competences/ })
      .click();
    const picker = page.locator('fieldset[data-framework="esco"]');
    await picker.getByRole('combobox', { name: 'Search for a competence' }).fill(SKILL.name);
    await expect(
      picker.getByRole('option').filter({ hasText: new RegExp(`^${SKILL.name}`) }),
    ).toHaveCount(1);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(picker.getByRole('checkbox', { name: SKILL.name, exact: true })).toBeChecked();
    const saved = page.waitForResponse(
      (r) =>
        r.url().endsWith(`/api/admin/v1/courses/${courseId}`) && r.request().method() === 'PUT',
    );
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    expect((await saved).status()).toBe(200);
    const tagged = await adminApi<Course>(await bearer(), 'GET', `/courses/${courseId}`);
    expect(tagged.body.competences.map((c) => `${c.framework}:${c.code}`)).toEqual([
      `esco:${SKILL.code}`,
    ]);

    // 5. A visitor: the tag, the filter by the skill, and a group found by searching.
    const visitorContext = await newContext(browser);
    try {
      const visitor = await visitorContext.newPage();
      const card = visitor.locator('article.course-card', { hasText: TITLE });
      const filterUrl = `${PORTAL}/en/courses?competence=${encodeURIComponent(`esco:${SKILL.code}`)}`;
      await visitor.goto(filterUrl, { waitUntil: 'networkidle' });
      await expect(card).toHaveCount(1);
      await expect(card.locator('.course-card__competences')).toContainText(SKILL.name);

      await visitor.goto(`${PORTAL}/en/courses`, { waitUntil: 'networkidle' });
      const filter = visitor.locator('fieldset[data-framework="esco"]');
      const search = filter.getByRole('combobox', { name: 'Search competences' });
      // Under the title of the group and as wide as it, not squeezed beside it.
      const [box, group] = [await search.boundingBox(), await filter.boundingBox()];
      expect(box!.width).toBeGreaterThan(group!.width * 0.8);
      await search.fill(GROUP.name);
      await filter
        .getByRole('option')
        .filter({ hasText: new RegExp(`^${GROUP.name}`) })
        .first()
        .click();
      await visitor.waitForURL(/competence=esco(:|%3A)/);
      expect(new URL(visitor.url()).searchParams.get('competence')).toBe(`esco:${GROUP.code}`);
      await visitor.goto(`${PORTAL}/en/courses?competence=esco:${GROUP.code}`, {
        waitUntil: 'networkidle',
      });
      await expect(card).toHaveCount(1);
      await expect(
        visitor.getByText(/This service uses the ESCO classification/).first(),
      ).toBeAttached();
    } finally {
      await visitorContext.close();
    }
  } finally {
    // 6. Clean-up, always: course out of the catalogue, switches back.
    const problems: string[] = [];
    const attempt = async (what: string, run: () => Promise<{ status: number }>, ok: number) => {
      try {
        const res = await run();
        if (res.status !== ok) problems.push(`${what}: HTTP ${res.status}`);
      } catch (error) {
        problems.push(`${what}: ${(error as Error).message}`);
      }
    };
    const call = async (method: 'POST' | 'DELETE', url: string, body?: unknown) =>
      adminApi(await bearer(), method, url, body);
    const withdrawn = { status: 'withdrawn' };
    if (offeringId) {
      const url = `/offerings/${offeringId}`;
      await attempt('withdraw the offering', () => call('POST', `${url}/status`, withdrawn), 200);
    }
    if (courseId) {
      const url = `/courses/${courseId}`;
      await attempt('withdraw the course', () => call('POST', `${url}/status`, withdrawn), 200);
    }
    if (offeringId) {
      const url = `/offerings/${offeringId}`;
      await attempt('delete the offering', () => call('DELETE', url), 204);
    }
    if (courseId) {
      const url = `/courses/${courseId}`;
      await attempt('delete the course', () => call('DELETE', url), 204);
    }
    if (before) {
      const { enabled, filterable, show_as_tag } = before;
      await attempt('switch the framework off', () => switches({ enabled: false }), 200);
      if (enabled) {
        await attempt(
          'restore the switches',
          () => switches({ enabled, filterable, show_as_tag }),
          200,
        );
      }
    }
    await context.close();
    await anon.dispose();
    expect(problems, 'clean-up').toEqual([]);
  }
});
