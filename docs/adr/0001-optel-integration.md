# ADR-0001: Operational Telemetry (OpTel) Integration in Milo

- **Status:** Draft
- **Date:** 2026-12-17
- **Jira:** [MWPW-220701](https://jira.corp.adobe.com/browse/MWPW-220701)
- **Related:** [MWPW-219991](https://jira.corp.adobe.com/browse/MWPW-219991) (`data-rum-source` due diligence), PR [#7377](https://github.com/adobecom/milo/pull/7377)

## Context

Adobe.com is standardizing real-user performance monitoring on AEM Operational Telemetry (OpTel: `@adobe/helix-rum-js`, `@adobe/helix-rum-enhancer`, `helix-rum-collector`, `helix-rum-bundler`, and OpTel Explorer) alongside 28-day CrUX and daily Lab/PSI checks.

Before this change, Milo's OpTel integration had several gaps:
- `libs/utils/samplerum.js` was an outdated embedded copy of `helix-rum-js` (4-char IDs, missing `bot:webdriver` tagging, missing CSP and DOM `Event` unhandled-rejection reporting, unstripped query strings in `referer`, and a bug where repeated `sampleRUM()` calls overwrote `sampleRUM.enhance` to a no-op).
- `sampleRUM()` only initialized inside `libs/scripts/delayed.js` (3 seconds after all sections finished), missing short visits and double-delaying `plugins/cwv.js` (which adds another 2s timer).
- Sampling was fixed at 1% (`weight = 100`) except on 404 pages, with no declarative per-page rate metadata working across consumer sites (`da-cc`, `da-dc`) that call `loadArea()` directly without `libs/scripts/scripts.js`.
- Active Milo personalization/promo manifests, Adobe Target/AJO tests, M@S commerce geo-overrides (e.g. `CH` / CHF pricing served on US URLs), and merch blocks were not visible in OpTel facets.
- Deep-linked tabs (`libs/blocks/tabs/tabs.js`) called synthetic `tabBtn.click()`, emitting untrusted `click` beacons (`bot:untrusted`) and breaking `checkpoint!=click` queries.

### Verified Upstream OpTel Constraints
All design decisions below respect the verified behavior of upstream OpTel services:
1. **Collector weights (`helix-rum-collector/src/utils.mjs:isReasonableWeight`):** Accepts only `[1, 10, 20, 100, 1000]` (`100%`, `10%`, `5%`, `1%`, `0.1%`). Unsupported weights (e.g. `5` for 20%) are silently dropped while returning HTTP `201`. Sampling `weight` must never change mid-pageview.
2. **Checkpoint allowlist (`isValidCheckpoint`):** Enforces a strict ~30-name allowlist. Custom `mark`/`timing`/`measure` checkpoints are silently dropped while returning HTTP `201`.
3. **Validator rules (`sourceTargetValidator`):**
   - `experiment`: `source` and `target` must both match `/^[\w-]+$/` (no `/`, spaces, `.`, or `:`).
   - `audience`: `source` must match `/^[\w-]+$/`, `target` must match `/^[\w-:]+$/`, and `source` must equal `'default'` or be present in `target.split(':')`.
   - Neither checkpoint requires a server-side allowlist; arbitrary Target/MEP names work automatically when formatted properly.
4. **URL and privacy sanitization (`s3-logger.mjs`, `cleanurl`):** Strips `?query` and `#hash`, strips JWTs/UUIDs/emails, truncates strings at 1,024 chars (`bloatControl`), and never persists IP address, cookies, or personal identifiers.
5. **Bundler and Explorer (`helix-rum-bundler`, `tools/oversight/slicer.js`):**
   - Hourly bundles on `bundles.aem.page` are the smallest download unit (no per-visit-ID API). Bundles exceeding 30 MB or 300k events/hour are downsampled automatically.
   - Explorer renders `*.source` and `*.target` as flat string facets (it does not split `:` in the UI).

---

## Decisions

### 1. Keep `libs/utils/samplerum.js` Embedded and Synced to `adobe/helix-rum-js@2.17.0`
- **Decision:** Sync `libs/utils/samplerum.js` to `adobe/helix-rum-js@2.17.0` (`src/index.js`) with three small Milo-specific adjustments: default weight `20` (5%), `?optel=` URL precedence placed alongside `?rum=` ahead of `window.SAMPLE_PAGEVIEWS_AT_RATE`, and suppressing `checkpoint === 'loadresource'` before forwarding to `window.hlx.rum.collector`.
- **Why not `rum-standalone.js` (copied or remote):**
  - `src/standalone.js` sets `window.RUM_BASE` from `document.currentScript.src`'s origin. Copied into Milo on `www.adobe.com`, it would route beacons to `https://www.adobe.com/.rum/*`, which currently returns `403` from Akamai.
  - Loading `rum-standalone.js` remotely adds a cross-origin script fetch for 100% of visitors (including unselected visitors) and lacks ES module exports for Milo callers (`utils.js`, `404.js`, `delayed.js`).
  - `helix-rum-enhancer@^2` still auto-updates remotely from `https://rum.hlx.page`.
- **Standalone gnav safety:** `libs/utils/utils.js` loads `./samplerum.js` via dynamic `import()` inside `loadArea(document)` so `libs/navigation/build.mjs` (`deadWeightFilenames`) keeps it out of the standalone gnav bundle.

### 2. Two-Phase Initialization: Early `sampleRUM()` in `loadArea()`, `enhanceRum()` in `loadPostLCP()`, `delayed.js` Untouched
- **Decision:**
  - Call `initRum()` at the top of `loadArea(document)` (before `checkForPageMods()`), synchronously setting `window.SAMPLE_PAGEVIEWS_AT_RATE` and `window.hlx.RUM_MANUAL_ENHANCE = true`, then dynamically importing `./samplerum.js` and invoking `sampleRUM()` to emit `top` and attach error/rejection/CSP listeners immediately.
  - Call `enhanceRum()` (`sampleRUM.enhance()` + `observeCustomElementBlocksForRUM()`) inside `loadPostLCP()` (with an idempotent fallback in `documentPostSectionLoading()` for 0-section pages), matching `adobe/aem-boilerplate`.
  - Leave `libs/scripts/delayed.js` completely unchanged (preserving `addRUMCampaignTrackingParameters` for `sdid`/`mv`/`mv2`).
- **Rationale:**
  - Consumer sites (`da-cc`, `da-dc`) call `loadArea()` directly without running `libs/scripts/scripts.js`, so early init and metadata rate resolution must live in `loadArea()`.
  - Deferring `sampleRUM.enhance()` to `delayed.js` caused a double delay (`3s delayed.js + 2s cwv.js`, reaching 27-32s on Slow 4G mobile plans pages), dropping `cwv`, `click`, `experiment`, `audience`, and `viewblock` for fast visitors and flattening all above-the-fold `viewblock` timestamps to enhancer boot time.
  - Running `enhanceRum()` in `loadPostLCP()` only affects sampled visitors (5% default / 10% high; 0 cost for the remaining 90-95%), flushes `experiment` and `audience` immediately, attaches `cwv.js` ~20s earlier on mobile, and allows `blocksMO` to record async `<merch-card-collection>` `viewblock` near its true card-ready time.

### 3. Sampling Defaults and Interchangeable `rum-rate` / `pageperf-rate` Metadata
- **Decision:**
  - Default sampling weight across Milo pages is **`20` (5%)**. Exceeding the 30 MB / 300k hourly bundler threshold is acceptable because `helix-rum-bundler` downsamples automatically while higher sampling improves daily mobile CWV depth on priority pages.
  - Support `<meta name="rum-rate">` and `<meta name="pageperf-rate">` interchangeably, evaluated once before the first `sampleRUM()` call so `weight` never changes mid-pageview.
  - Precedence: `?rum=` > `?optel=` > pre-set `window.SAMPLE_PAGEVIEWS_AT_RATE` > `<meta name="rum-rate">` > `<meta name="pageperf-rate">` > `<meta name="template" content="404">` (`high`, weight `10`) > default (`20`, 5%).
  - Allowed metadata values:
    - Named rates: `high` (10%, weight `10`), `default` (5%, weight `20`), `medium` (1%, weight `100`), `low` (0.1%, weight `1000`), `off` (0%, weight `0`).
    - Collector weights: `10`, `20`, `100`, `1000`, `0`.
  - **100% (`on` / `1`) is blocked in page metadata** and allowed only via URL overrides (`?rum=on` or `?optel=on`).
  - Existing Lana `pageperf` (`logWebVitals.js` in `loadDeferred()`) keeps numeric percentage support (e.g. `pageperf-rate="20"` stays `20%` for Lana while resolving to weight `20` = 5% for OpTel) and converts named rates (`high`: 10, `default`: 5, `medium`: 1, `low`: 0.1, `off`: 0) safely instead of `NaN`.

### 4. Checkpoint Split and Unified Naming Taxonomy (`experiment` vs `audience`)
- **Decision:** Separate treatments from persistent context/state using lowercase kebab-case (`[a-z0-9-]`), max 64 chars, zero PII/UUIDs/query values, and fixed domain prefixes:
  - **`experiment`** = treatments and tests that change over time (Adobe Target/AJO tests, timed promos, MEP split tests).
  - **`audience`** = persistent context and page state (M@S commerce market, MEP visitor segments, initial/deep-linked tab state).

| System | File | Checkpoint | `source` | `target` |
|---|---|---|---|---|
| **M@S Commerce Market** | `libs/blocks/merch/merch.js` (`initService`) | `audience` | `mas-<lang>-<country>` (e.g. `mas-en-ch`) | Native: `mas-<lang>-<country>`<br>Geo override: `mas-<lang>-<pageCountry>:mas-<lang>-<country>` (e.g. `mas-en-us:mas-en-ch`) |
| **Adobe Target / AJO** | `libs/features/personalization/personalization.js` (`applyPers`) | `experiment` | `tgt-<activity>` / `ajo-<activity>` | `<variant>` (e.g. `control`, `experience-b`; leading `target-` stripped) |
| **MEP Promos & Tests** | `libs/features/personalization/personalization.js` (`applyPers`) | `experiment` | `promo-<name>` / `mep-<name>` | `<variant>` (nickname before `:`, `param-*=...` stripped) |
| **MEP Personalization (PZN Segments)** | `libs/features/personalization/personalization.js` (`applyPers`) | `audience` | `mep-<segment>` or `default` | `mep-<manifest>:<seg1>:<seg2>...` (shared across segments of that manifest; falls back to `<manifestSlug>:<source>` if >15 segments or >256 chars) |
| **Initial / Deep-Linked Tabs** | `libs/blocks/tabs/tabs.js`, `libs/c2/blocks/tabs/tabs.js` (`initTabs`) | `audience` | `tab-<tabsId>-<tabKey>` (uses `data-deeplink` when authored, else tab key) | `tab-<tabsId>:<tab1>:<tab2>...` (emitted once on initial render for visible tab blocks only, never on user clicks) |

- All emitters deduplicate per pageview (critical for post-LCP `martechReturned` `applyPers()` calls where `cleanAndSortManifestList()` merges prior manifests back in), skip unselected pageviews, handle `window.hlx.rumInit` promises cleanly, exclude `default`/disabled experiment entries, and strip emails, UUIDs, and opaque `AT:` Target IDs.
- Sharing a single `audience.target` per tab group or MEP PZN manifest lets OpTel Explorer filter to that dimension in one click and compare every tab or segment side-by-side in `audience.source` with p75 CWV and statistical significance highlights.

#### Example Unlocked Diagnostic Workflow
Because `mep-*`, `tab-*`, and `mas-*` are distinct prefixed dimensions emitted on the same page view, we can isolate slowness introduced by a specific MEP manifest inside a specific tab for a non-US M@S commerce country visiting a US page:
- **In OpTel Explorer UI** (cross-facet filters use AND):
  - `url`: `https://www.adobe.com/creativecloud/plans.html`
  - `experiment.source`: `promo-<name>` / `tgt-<activity>` / `mep-<test>` (promo or test manifest)
  - `audience.source`: `tab-plan-team` (specific tab)
  - `audience.target`: `mas-en-us:mas-en-ch` (Switzerland commerce geo-override on the US page)
- **In `@adobe/rum-distiller` scripts/reports** (supports full AND across any number of `audience.source` values via the `'every'` combinator or per-prefix facets):
  - Intersect `url` + `mep-<segment>` + `tab-<tabsId>-<tabKey>` + `mas-en-ch` simultaneously (using a multi-day/weekly window so each slice has `n >= 10` samples for p75, made feasible by the 5% default rate and ~83% `loadresource` reduction).

### 5. Deep-Linked Tab Isolation (`libs/blocks/tabs/tabs.js` & `libs/c2/blocks/tabs/tabs.js`)
- **Decision:** Extract `activateTab(target, config)` from `changeTabs(e, config)` and call `activateTab()` directly in `configTabs()` for `?tab=`, custom `?<id>=`, and `active-tab` / `sessionStorage` initialization instead of `tabBtn.click()` / `sel.click()`.
- **Rationale:** Programmatic `.click()` bubbles an untrusted `MouseEvent` (`isTrusted: false`) to `document`, causing `helix-rum-enhancer` to emit `checkpoint: "click"` tagged with `+http://event.untrusted` (`bot:untrusted`), corrupting both bot filtering and `viewblock` + `checkpoint!=click` deep-link queries. Direct `activateTab()` preserves all ARIA attributes, panel visibility, `milo:tab:changed`, storage, and redirect behavior with zero synthetic clicks.

### 6. Merch Block `viewblock` Tracking
- **Decision:** Set `data-block-name` and `data-block-status="loaded"` on:
  - `div.collection-container` in `libs/blocks/merch-card-collection-autoblock/merch-card-collection-autoblock.js` (`merch-card-collection`)
  - `div.mas-compare-chart-container` in `libs/blocks/mas-compare-chart-autoblock/mas-compare-chart-autoblock.js` (`mas-compare-chart`)
  - Standalone `<merch-card>` in `libs/blocks/merch-card-autoblock/merch-card-autoblock.js` and `libs/blocks/merch-card/merch-card.js` (`merch-card`)
  - `<merch-whats-included>` in `libs/blocks/merch-whats-included/merch-whats-included.js` (`merch-whats-included`)
- **Custom-element observer hook:** Because `helix-rum-enhancer`'s initial scan queries only `div[data-block-status="loaded"]` while `blocksMO` accepts any element whose `data-block-status` mutates to `"loaded"`, `observeCustomElementBlocksForRUM()` re-notifies `[data-block-status="loaded"]:not(div)` once when the enhancer script finishes loading.
- **Granularity:** Collections emit **1** `viewblock` beacon (e.g. `#tab-panel-plan-1 .merch-card-collection`) rather than 30+ per-card beacons.

### 7. Suppress Noisy `loadresource` Checkpoints Without Forking `helix-rum-enhancer`
- **Decision:** Drop `checkpoint === 'loadresource'` inside `libs/utils/samplerum.js` before calling `window.hlx.rum.collector(...)`, while preserving `missingresource` (4xx/5xx failures) and all other checkpoints.
- **Rationale:**
  - Live captures on `/creativecloud/plans.html` showed `loadresource` generating **35-39 out of ~49-53 POST beacons per pageview (~75-86% of events and ~85% of bytes)**, mostly for below-the-fold `.plain.html` fragments and inactive promo JSONs, inflating hourly `www.adobe.com` bundles toward the 30 MB / 300k downsampling threshold.
  - Because `helix-rum-enhancer` (`modules/index.js:19,244`) calls `window.hlx.rum.sampleRUM('loadresource', ...)` rather than `trackCheckpoint()` directly, filtering inside `libs/utils/samplerum.js` suppresses transmission before `trackCheckpoint()`, `maxEvents`, or `navigator.sendBeacon()` run, with zero custom enhancer fork to maintain.
  - If specific commerce endpoints (`/mas/io/fragment`, `/web_commerce_artifact`) are later added upstream, this guard can be narrowed to an explicit path allowlist.

### 8. User Timings vs Buffered OpTel Timings
- **Decision:** Do not attempt to emit browser User Timing entries (`performance.mark` / `performance.measure`) as custom OpTel checkpoints; collector silently drops them.
- **Guidance:**
  - Use `cwv-lcp` (buffered `largest-contentful-paint`) for render timing.
  - Use `loadresource` (buffered `PerformanceResourceTiming`, allowlisted if re-enabled later for commerce APIs) for network durations.
  - Treat `viewblock` as visibility/ready presence (driven by `IntersectionObserver`), not a substitute for buffered load timing on above-the-fold blocks that finish before `enhanceRum()`.

---

## Consequences & Trade-Offs

- **Hourly bundle volume:** Suppressing `loadresource` cuts per-pageview OpTel volume by ~75-85% (from ~50 beacons down to ~10-13 on plans pages), offsetting much of the 5x increase from moving default sampling from 1% to 5% and delaying hourly downsampling above 30 MB / 300k events.
- **Minor upstream divergence in `samplerum.js`:** Keeping `weight = 20` default, `?optel=` precedence, and the `loadresource` filter requires preserving three lines when future `helix-rum-js` releases are synced.
- **Sampled `loadPostLCP` overlap:** On the 5% sampled visits of heavy M@S plans pages where cards hydrate after `loadPostLCP()`, fetching the 6 small enhancer scripts overlaps with card hydration; 95% of visits pay zero cost.

---

## Follow-Ups (Tracked Outside PR #7377)

1. **Upstream `adobe/helix-rum-enhancer` (commerce APIs in `loadresource`):**
   - If commerce API durations (`/mas/io/fragment`, `/web_commerce_artifact`) are needed in OpTel later, coordinate upstream inclusion in `helix-rum-enhancer` and narrow Milo's `loadresource` guard to allowlist only those endpoints.
2. **Granular LCP/CLS element attribution (`data-rum-source`):**
   - Tracked in **MWPW-219991** (due diligence). Because `sourceSelector()` checks `data-rum-source` only on the exact leaf element and stops `srcContext` at custom elements like `<merch-card>`, leaf slot elements currently collapse to `"merch-card"`.

---

## Verification

- **Unit tests:** `test/utils/samplerum.test.js`, `test/features/personalization/personalization.test.js`, `test/blocks/merch/merch.test.js`, `test/blocks/tabs/tabs.test.js`, plus `delayed`, `404`, `utils`, `logWebVitalsUtils`, and merch block suites.
- **Manual DevTools check:** Open any Milo page with `?optel=on` or `?rum=on`, open DevTools -> Network -> filter by **`.rum/`** with request type **`All`** or **`Other`** (not `Fetch/XHR`, because `sendBeacon` requests have type `ping`), and Console (Verbose) filtered by `ping:`.
- **Live OpTel verification:** Confirmed end-to-end in `bundles.aem.page` (`www.adobe.com` slot `2026/12/17/11`, visit `ef9290049`, 49 events): `top` (`440 ms`), `experiment` (`plans-pzn` / `phone`, `789 ms`), `audience` (`mas-en-ch` / `mas-en-us:mas-en-ch`, `1465 ms`), `viewblock` (`#tab-panel-plan-1 .merch-card-collection`, `3385 ms`), and `cwv` (`TTFB`, `LCP`, `CLS`), with 0 errors and 0 synthetic clicks.
