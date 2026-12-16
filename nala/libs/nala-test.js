/**
 * Base Playwright test fixture for Nala.
 *
 * Extends the default `context` fixture to install EDS request pacing on every test context,
 * keeping combined RPS under the AEM.live 200 rps per-hostname limit.
 * Covers all pages in the context including those created with context.newPage().
 * See eds-throttle.js for configuration env vars (NALA_EDS_MAX_RPS, NALA_EDS_THROTTLE_DISABLED).
 *
 * Usage — replace the @playwright/test import in test files:
 *   import { test, expect } from '../../libs/nala-test.js';
 */

import { test as base, expect } from '@playwright/test';
import { installEdsThrottleOnContext, resolveEdsMaxRps, throttleEdsGap } from './eds-throttle.js';
import { isEdgeCacheEnabled, isCacheable, isEdsSubresourceUrl, fulfillFromEdgeCache } from './edge-cache.js';

async function installEdgeCacheOnContext(context) {
  const maxRps = resolveEdsMaxRps();
  const pace = maxRps > 0 ? () => throttleEdsGap(maxRps) : undefined;
  // Route only EDS subresource URLs: an intercepted page navigation can stall in WebKit while
  // cached subresources are being fulfilled (tabs deeplink goto hang).
  await context.route(isEdsSubresourceUrl, async (route) => {
    const request = route.request();
    try {
      if (isCacheable(request)) {
        await fulfillFromEdgeCache(route, pace);
        return;
      }
      if (pace && request.url().includes('.aem.live')) await pace();
      await route.continue();
    } catch {
      await route.continue().catch(() => {});
    }
  });
}

// Runners sit in several Azure regions. Milo asks Akamai for the visitor's country, so on a
// runner outside the US every page opens the georouting modal, which then swallows clicks
// (modal, review, table, merch-card timeouts). Pin the country Milo reads first, the way a
// US visitor's session would have it; a ?akamaiLocale= or ?country= in the URL still wins.
// Adobe's privacy script does the same with its own key: in a GDPR country it opens the
// OneTrust banner over the footer (region picker timeouts). ?customPrivacyLocation= still wins.
export async function pinVisitorCountry(context) {
  await context.addInitScript(() => {
    try {
      if (!sessionStorage.getItem('akamai')) sessionStorage.setItem('akamai', 'us');
      if (!sessionStorage.getItem('feds_location')) sessionStorage.setItem('feds_location', '{"country":"US"}');
    } catch { /* opaque origins have no sessionStorage */ }
  });
}

export const test = base.extend({
  context: async ({ context }, use) => {
    await pinVisitorCountry(context);
    if (isEdgeCacheEnabled()) await installEdgeCacheOnContext(context);
    else await installEdsThrottleOnContext(context);
    await use(context);
  },
});

export { expect };
