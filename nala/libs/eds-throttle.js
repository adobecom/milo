/**
 * Pace requests to EDS / Helix preview hosts (~200 rps tenant limit).
 *
 * AEM.live answers 429 to a single IP that exceeds ~200 rps per hostname and keeps answering
 * 429 for about a minute, so one unpaced burst fails every test that loads a page in that window.
 *
 * Throttle state is per Playwright *worker process*. Multiple workers each run their own chain,
 * so effective RPS to the same hostname is multiplied. Per-worker RPS is derived from the
 * concurrent worker count: perWorkerRps = floor(180 / workers). The count defaults to the
 * MAS CI job (mas-chromium + mas-firefox + mas-webkit, each workers:2 = 6 → 30 rps each).
 * Document requests (page.goto navigations) are exempt so they never queue behind the chain.
 * Active on all runs (CI and local). Override env vars:
 *   NALA_EDS_THROTTLE_DISABLED=1   disable entirely
 *   NALA_EDS_MAX_RPS=<n>           force a specific per-worker cap
 *   NALA_WORKER_COUNT=<n>          concurrent workers sharing the budget (default 6)
 */

/** Combined RPS budget with headroom under the 200 rps/hostname tenant limit. */
const EDS_SAFE_TOTAL_RPS = 180;
/** Default concurrent workers: the MAS CI job (mas-chromium + mas-firefox + mas-webkit, workers:2 each). Set NALA_WORKER_COUNT for other jobs. */
const DEFAULT_CONCURRENT_WORKERS = 6;

export function resolveEdsMaxRps() {
  if (process.env.NALA_EDS_THROTTLE_DISABLED === '1') return 0;
  if (process.env.NALA_EDS_MAX_RPS !== undefined && process.env.NALA_EDS_MAX_RPS !== '') {
    const v = Number.parseInt(process.env.NALA_EDS_MAX_RPS, 10);
    if (Number.isFinite(v) && v > 0) return v;
    console.warn(`[NALA] NALA_EDS_MAX_RPS="${process.env.NALA_EDS_MAX_RPS}" is not a positive integer — ignoring, falling back to worker-derived default.\n`);
  }
  const workers = Number.parseInt(process.env.NALA_WORKER_COUNT ?? `${DEFAULT_CONCURRENT_WORKERS}`, 10);
  const n = Number.isFinite(workers) && workers > 0 ? workers : DEFAULT_CONCURRENT_WORKERS;
  return Math.floor(EDS_SAFE_TOTAL_RPS / n);
}

export function isEdsEdgeHost(url) {
  try {
    const { hostname } = new URL(url);
    return (
      hostname.endsWith('.aem.live')
      || hostname.endsWith('.aem.page')
      || hostname.endsWith('.hlx.page')
      || hostname.endsWith('.hlx.live')
      || hostname === 'aem.live'
    );
  } catch {
    return false;
  }
}

/**
 * Serialize route.continue() for EDS hosts with a minimum gap (per worker).
 * @param {number} maxRps
 */
export function throttleEdsGap(maxRps) {
  const minGapMs = 1000 / maxRps;
  if (!globalThis.edsThrottleChain) {
    globalThis.edsThrottleChain = Promise.resolve();
  }

  const next = globalThis.edsThrottleChain.then(async () => {
    const last = globalThis.edsThrottleLastContinueAt ?? 0;
    const now = Date.now();
    const wait = Math.max(0, minGapMs - (now - last));
    if (wait > 0) {
      // eslint-disable-next-line no-promise-executor-return
      await new Promise((r) => { setTimeout(r, wait); });
    }
    globalThis.edsThrottleLastContinueAt = Date.now();
  });

  globalThis.edsThrottleChain = next.catch(() => {});
  return next;
}

export function logEdsThrottleOnce(edsMaxRps) {
  if (edsMaxRps <= 0 || globalThis.edsThrottleLogged) return;
  globalThis.edsThrottleLogged = true;
  const workers = Number(process.env.NALA_WORKER_COUNT) || DEFAULT_CONCURRENT_WORKERS;
  console.info(
    `[NALA] EDS throttle active: ~${edsMaxRps} rps/worker × ${workers} workers = `
    + `~${edsMaxRps * workers} rps combined (budget ${EDS_SAFE_TOTAL_RPS}). `
    + 'Set NALA_EDS_THROTTLE_DISABLED=1 to disable or NALA_EDS_MAX_RPS to override.\n',
  );
}

/**
 * Register a route handler that paces EDS-bound requests on a Playwright browser context.
 * Covers all pages in the context, including those created with context.newPage().
 * Called automatically from the nala-test.js base fixture for every test.
 * @param {import('@playwright/test').BrowserContext} context
 */
export async function installEdsThrottleOnContext(context) {
  const edsMaxRps = resolveEdsMaxRps();
  if (edsMaxRps <= 0) return;
  logEdsThrottleOnce(edsMaxRps);
  await context.route('**/*', async (route) => {
    const req = route.request();
    if (req.resourceType() !== 'document' && isEdsEdgeHost(req.url())) {
      await throttleEdsGap(edsMaxRps);
    }
    await route.continue();
  });
}
