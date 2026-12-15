// SPDX-FileCopyrightText: 2026 Lluís Alfons Ariño
// SPDX-License-Identifier: EUPL-1.2
/**
 * Renewal of the admin session while the page stays open (spec §2.2, §4): an
 * access token lives 300 s and the panel renews it on demand with the refresh
 * token it keeps in memory, before a request and before a navigation between
 * admin pages, so that the administrator is not asked to sign in while the
 * Keycloak session is alive.
 *
 * The test does not wait five minutes: it moves the page's clock six minutes
 * ahead, which is what makes the client consider its token expired. The renewal
 * itself is real: Keycloak's token endpoint answers the refresh request and the
 * API accepts the new token (still `acr=mfa`). Nothing is created or changed.
 */
import { expect, test, type Request } from '@playwright/test';
import { until } from '../lib/api';
import { AUTH, PORTAL } from '../lib/config';
import { allianceSession } from '../lib/local-account';
import { decodeJwt } from '../lib/util';

const TOKEN_ENDPOINT = `${AUTH}/realms/oecp/protocol/openid-connect/token`;
const SIX_MINUTES = '06:00';

test('an expired access token is renewed before a request and before a navigation', async ({
  browser,
}) => {
  const { context, page, api } = await allianceSession(browser);
  try {
    // Every request to the token endpoint from here on, with its grant type and answer.
    const grants: { grant: string | null; status: number }[] = [];
    const pending = new Set<Promise<void>>();
    page.on('request', (request: Request) => {
      if (request.url() !== TOKEN_ENDPOINT || request.method() !== 'POST') return;
      const grant = new URLSearchParams(request.postData() ?? '').get('grant_type');
      const done = request.response().then((response) => {
        grants.push({ grant, status: response?.status() ?? 0 });
      });
      pending.add(done);
    });
    const settled = async () => {
      await Promise.all(pending);
      return grants;
    };

    await page.getByRole('link', { name: 'Network status' }).click();
    await page.waitForURL(/\/en\/admin\/network/);
    const refresh = page.getByRole('button', { name: 'Refresh', exact: true });
    await expect(refresh).toBeVisible();
    const first = await until(() => api.token);
    expect(await settled(), 'no renewal while the token is valid').toEqual([]);

    // 1. Six minutes on the same page, then an action: the request carries a new token.
    await page.clock.install();
    await page.clock.fastForward(SIX_MINUTES);
    const reloaded = page.waitForResponse(
      (r) => r.url().startsWith(`${PORTAL}/api/admin/v1/network-status`) && r.status() !== 304,
    );
    await refresh.click();
    expect((await reloaded).status()).toBe(200);
    const second = await until(() => (api.token !== first ? api.token : undefined));
    expect(await settled()).toEqual([{ grant: 'refresh_token', status: 200 }]);
    const claims = decodeJwt(second);
    expect(claims.acr).toBe('mfa');
    expect(claims.sub).toBe(decodeJwt(first).sub);
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toHaveCount(0);

    // 2. Six more minutes, then back to the dashboard: no sign-in prompt, the account is shown.
    await page.clock.fastForward(SIX_MINUTES);
    await page.getByRole('link', { name: 'Back to the dashboard' }).click();
    await page.waitForURL((u) => u.pathname === '/en/admin');
    await expect(page.getByRole('heading', { name: 'Your account' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toHaveCount(0);
    const third = await until(() =>
      api.token !== first && api.token !== second ? api.token : undefined,
    );
    expect(decodeJwt(third).acr).toBe('mfa');
    expect(await settled()).toEqual([
      { grant: 'refresh_token', status: 200 },
      { grant: 'refresh_token', status: 200 },
    ]);
  } finally {
    await context.close();
  }
});
