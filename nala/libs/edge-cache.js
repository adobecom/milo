/**
 * Per-worker cache for EDS subresources (libs, fragments, media, json).
 *
 * Every test gets a fresh browser context, so each one re-downloads the same /libs/ files.
 * Within one CI run that content does not change, so a worker replays the first 200 response
 * for any later GET of the same URL. This cuts requests to the ~200 rps/hostname AEM.live
 * limit and the per-request latency. Documents (page navigations) are never cached.
 *
 * Opt in with NALA_EDGE_CACHE=1.
 */
import { appendFileSync } from 'node:fs';
import { isEdsEdgeHost } from './eds-throttle.js';

const SKIP_HEADERS = new Set(['content-encoding', 'content-length', 'transfer-encoding']);

export const isEdgeCacheEnabled = () => process.env.NALA_EDGE_CACHE === '1';

const stats = { hits: 0, misses: 0 };

function cache() {
  if (!globalThis.nalaEdgeCache) {
    globalThis.nalaEdgeCache = new Map();
    process.on('exit', () => {
      const log = process.env.NALA_EDGE_CACHE_LOG;
      if (log) appendFileSync(log, `${stats.hits} ${stats.misses}\n`);
    });
  }
  return globalThis.nalaEdgeCache;
}

export function isCacheable(request) {
  return request.method() === 'GET'
    && request.resourceType() !== 'document'
    && isEdsEdgeHost(request.url());
}

/**
 * Route predicate: EDS URLs with a file extension (libs, .plain.html fragments, json, media).
 * Extensionless and *.html pages are left unrouted so navigations never go through a handler.
 * @param {URL} url
 */
export function isEdsSubresourceUrl(url) {
  const path = url.pathname;
  return isEdsEdgeHost(url.href)
    && /\.[a-z0-9]+$/i.test(path)
    && (!path.endsWith('.html') || path.endsWith('.plain.html'));
}

async function load(route) {
  const response = await route.fetch();
  const status = response.status();
  const headers = Object.fromEntries(
    Object.entries(response.headers()).filter(([k]) => !SKIP_HEADERS.has(k.toLowerCase())),
  );
  return { status, headers, body: await response.body() };
}

/**
 * Serve a cacheable request from the worker cache, fetching it once on a miss.
 * @param {import('@playwright/test').Route} route
 * @param {() => Promise<void>} [beforeFetch] runs only on a cache miss (e.g. EDS pacing)
 */
export async function fulfillFromEdgeCache(route, beforeFetch) {
  const key = route.request().url();
  const store = cache();
  let entry = store.get(key);
  if (entry) stats.hits += 1;
  else {
    stats.misses += 1;
    entry = (async () => {
      if (beforeFetch) await beforeFetch();
      return load(route);
    })();
    store.set(key, entry);
  }
  let res;
  try {
    res = await entry;
  } catch (e) {
    store.delete(key);
    throw e;
  }
  if (res.status !== 200) store.delete(key);
  await route.fulfill(res);
}
