---
id: TEL-0001
title: Standardize Operational Telemetry integration in Milo
status: active
scope: project
related: ['adr:Adobe-acom/core/KNOW-0000', 'adr:Adobe-acom/core/KNOW-0001']
---

# TEL-0001. Standardize Operational Telemetry integration in Milo

## Context

Adobe.com is standardizing real-user performance monitoring on AEM Operational Telemetry (OpTel: `@adobe/helix-rum-js`, `@adobe/helix-rum-enhancer`, `helix-rum-collector`, `helix-rum-bundler`, and OpTel Explorer) alongside 28-day CrUX and daily Lab/PSI checks.

Before this decision, Milo's OpTel integration had several gaps:

- `libs/utils/samplerum.js` was an outdated embedded copy of `helix-rum-js` (4-char IDs, missing `bot:webdriver` tagging, missing CSP and DOM `Event` unhandled-rejection reporting, unstripped query strings in `referer`, and a bug where subsequent `sampleRUM()` calls overwrote `sampleRUM.enhance` to a no-op).
- `sampleRUM()` initialized only inside `libs/scripts/delayed.js` (3 seconds after all sections finished), missing short visits and double-delaying `plugins/cwv.js` (which adds another 2s timer, reaching 27-32s on Slow 4G mobile plans pages).
- Sampling was fixed at 1% (`weight = 100`) except on 404 pages, with no declarative per-page rate metadata working across consumer sites (`da-cc`, `da-dc`) that call `loadArea()` directly without `libs/scripts/scripts.js`.
- Active Milo personalization/promo manifests, Adobe Target/AJO tests, M@S commerce geo-overrides (for example Switzerland / CHF pricing served on a US URL), initial/deep-linked tabs, and merch blocks were not visible in OpTel facets.
- Deep-linked tabs (`libs/blocks/tabs/tabs.js` and `libs/c2/blocks/tabs/tabs.js`) called synthetic `.click()`, emitting untrusted `click` beacons (`bot:untrusted`) and breaking `checkpoint!=click` queries.
- Default `loadresource` tracking emitted 35-39 POST beacons per plans page view (~75-86% of events and ~85% of bytes), mostly for below-the-fold `.plain.html` fragments and inactive promo JSONs, inflating hourly `www.adobe.com` bundles toward the 30 MB / 300k downsampling threshold.

Upstream OpTel constraints verified directly in the collector, bundler, and Explorer codebases:

1. **Weights (`helix-rum-collector/src/utils.mjs:isReasonableWeight`):** Accepts only `[1, 10, 20, 100, 1000]` (`100%`, `10%`, `5%`, `1%`, `0.1%`). Unsupported weights (such as `5` for 20%) are silently dropped while returning HTTP `201`. Sampling `weight` must never change mid-pageview.
2. **Checkpoint allowlist (`isValidCheckpoint`):** Enforces a strict ~30-name allowlist. Custom `mark`/`timing`/`measure` checkpoints are silently dropped while returning HTTP `201`.
3. **Validator rules (`sourceTargetValidator`):**
   - `experiment`: `source` and `target` must both match `/^[\w-]+$/`.
   - `audience`: `source` must match `/^[\w-]+$/`, `target` must match `/^[\w-:]+$/`, and `source` must equal `'default'` or be present in `target.split(':')`.
   - Neither requires a server-side allowlist; arbitrary Target/MEP slugs are accepted once formatted properly.
4. **Sanitization (`s3-logger.mjs`, `cleanurl`, `bloatControl`):** Strips `?query`, `#hash`, JWTs, UUIDs, and emails, truncates strings at 1,024 chars, and never persists IP addresses, cookies, or personal identifiers.
5. **Bundler and Explorer (`helix-rum-bundler`, `tools/oversight/slicer.js`):** Hourly bundles on `bundles.aem.page` are the smallest download unit (no per-visit-ID API) and downsample automatically above 30 MB or 300k events/hour. Explorer renders `*.source` and `*.target` as flat string facets.

## Decision

We will standardize Milo's OpTel integration around seven rules:

### 1. Embedded `libs/utils/samplerum.js` synced to `adobe/helix-rum-js@2.18.1`
- Keep `sampleRUM` embedded in `libs/utils/samplerum.js` (synced to `adobe/helix-rum-js@2.18.1/src/index.js`, including the `window.RUM_BASE` DOM-clobbering guard) with three Milo adjustments:
  1. Default sampling weight `20` (5%) instead of `100` (1%), with `20: 20` and `default: 20` keys in `rateValue`.
  2. URL precedence `params.get('rum') || params.get('optel') || window.SAMPLE_PAGEVIEWS_AT_RATE || (currentScript && currentScript.dataset.rate)` so both `?rum=` and `?optel=` override page metadata.
  3. Suppress `checkpoint === 'loadresource'` before calling `window.hlx.rum.collector(...)`, preserving `missingresource` (4xx/5xx failures) and all other checkpoints without forking `helix-rum-enhancer`.
- Import `./samplerum.js` dynamically inside `loadArea(document)` so `libs/navigation/build.mjs` (`deadWeightFilenames`) keeps it excluded from the standalone gnav bundle.

### 2. Two-phase initialization (`loadArea()` + `loadPostLCP()`), keeping `delayed.js` untouched
- Call `initRum()` at the top of `loadArea(document)` (before `checkForPageMods()`), synchronously configuring `window.SAMPLE_PAGEVIEWS_AT_RATE` and `window.hlx.RUM_MANUAL_ENHANCE = true`, then dynamically importing `./samplerum.js` to send `top` and register early error/rejection/CSP listeners immediately across all Milo consumers (`da-cc`, `da-dc`, and Milo sites). Catch import/init failures inside `initRum()` (logging once at warning severity via Lana and resolving to `null`) so telemetry fetch failures never create unhandled promise rejections.
- Remove the duplicate 404 pre-set from `libs/scripts/scripts.js` so `configureRumRate()` is the single owner of the rate precedence across all Milo sites.
- Call `enhanceRum()` (`sampleRUM.enhance?.()` + `observeCustomElementBlocksForRUM()`) in `loadPostLCP()` (with an idempotent fallback in `documentPostSectionLoading()` for 0-section pages).
- Leave `libs/scripts/delayed.js` unchanged (preserving existing `addRUMCampaignTrackingParameters` for `sdid`/`mv`/`mv2`).

### 3. Sampling defaults and interchangeable `rum-rate` / `pageperf-rate` metadata
- Default sampling weight across Milo pages is `20` (5%).
- Evaluate `<meta name="rum-rate">` and `<meta name="pageperf-rate">` once before the first `sampleRUM()` call so `weight` never changes mid-pageview.
- Precedence: `?rum=` > `?optel=` > pre-set `window.SAMPLE_PAGEVIEWS_AT_RATE` > `<meta name="rum-rate">` > `<meta name="pageperf-rate">` > `<meta name="template" content="404">` (`high`, weight `10`) > default (`20`, 5%).
- Allowed OpTel metadata values: named rates (`high`, `default`, `medium`, `low`, `off`) and collector weights (`10`, `20`, `100`, `1000`, `0`). Block 100% (`on` / `1`) in page metadata (100% sampling is URL-only via `?rum=on` or `?optel=on`).
- Keep legacy Lana `pageperf` (`logWebVitals.js` in `loadDeferred()`) working via `parsePageperfRate(pageperfRate, rumRate)`: named rates map identically (`high`: 10, `default`: 5, `medium`: 1, `low`: 0.1, `off`: 0), `rum-rate` collector weights convert to Lana percentages (`1000` -> `0.1`, `100` -> `1`, `20` -> `5`, `10` -> `10`, `0` -> `0`), and numeric `pageperf-rate` values stay Lana percentages (note: numeric `pageperf-rate` values are read as collector weights by OpTel and percentages by Lana, so prefer named rates or `rum-rate` when driving both; when neither meta is set, `parsePageperfRate()` returns `undefined`, activating `logWebVitals.js`'s 50% default instead of the prior `NaN` 100% quirk).

### 4. Unified `experiment` vs `audience` taxonomy
We will separate treatments from persistent context/state using lowercase kebab-case (`[a-z0-9-]`), max 64 chars, zero PII/UUIDs/query values, and fixed domain prefixes, backed by shared helpers in `libs/utils/utils.js` (`toRumSlug`, `trackRumCheckpoint`, `buildTabRumAudience`):

- **`experiment`** = treatments and tests that change over time (Adobe Target/AJO tests, timed promos, MEP split tests).
- **`audience`** = persistent context and page state (M@S commerce market, MEP visitor segments, initial/deep-linked visible tabs).

| System | File | Checkpoint | `source` | `target` |
| --- | --- | --- | --- | --- |
| M@S commerce market | `libs/blocks/merch/merch.js` (`initService`) | `audience` | `mas-<lang>-<country>` (e.g. `mas-en-ch`) | Native: `mas-<lang>-<country>`; geo override: `mas-<lang>-<pageCountry>:mas-<lang>-<country>` (e.g. `mas-en-us:mas-en-ch`) |
| Adobe Target / AJO | `libs/features/personalization/personalization.js` (`applyPers`) | `experiment` | `tgt-<activity>` / `ajo-<activity>` | `<variant>` (leading `target-` stripped; e.g. `control`, `experience-b`) |
| MEP promos and split tests | `libs/features/personalization/personalization.js` (`applyPers`) | `experiment` | `promo-<name>` / `mep-<name>` | `<variant>` (nickname before `:`, `param-*=...` stripped) |
| MEP personalization (PZN) | `libs/features/personalization/personalization.js` (`applyPers`) | `audience` | `mep-<segment>` or `default` | `mep-<manifest>:<seg1>:<seg2>...` (falls back to `<manifestSlug>:<source>` if >15 segments or >256 chars) |
| Initial / deep-linked tabs | `libs/blocks/tabs/tabs.js`, `libs/c2/blocks/tabs/tabs.js` (`initTabs`) | `audience` | `tab-<tabsId>-<tabKey>` (uses `data-deeplink` when authored, ignores `"undefined"`, falls back to 1-based tab index for non-Latin or colliding mixed-script labels) | `tab-<tabsId>:<tab1>:<tab2>...` (visible tabs only, emitted once on initial load, never on user clicks) |

All emitters route through `trackRumCheckpoint()` in `libs/utils/utils.js` to deduplicate per pageview (including across pre-LCP and post-LCP `martechReturned` `applyPers()` calls), skip unselected visits, and await in-flight `window.hlx.rumInit` promises. Personalization emitters exclude `default`/disabled experiment entries, normalize `manifestType` case-insensitively, check `ajo` before `target-` variant prefixes, exclude `test` manifests from PZN fallbacks, and strip emails, UUIDs, and opaque `AT:` Target IDs.

This unlocks multi-dimensional root-cause slicing across `mep-*`, `tab-*`, and `mas-*` on the same page view (for example isolating slowness from a specific MEP manifest inside a specific tab for a non-US commerce country on a US page):
- In OpTel Explorer UI (cross-facet filters use AND): combine `url`, `experiment.source` (`promo-*` / `tgt-*` / `mep-*`), `audience.source` (`tab-plan-team`), and `audience.target` (`mas-en-us:mas-en-ch`).
- In `@adobe/rum-distiller` scripts/reports: intersect any combination of `audience.source` values (`mep-*` AND `tab-*` AND `mas-*`) using the `'every'` combinator or per-prefix facets.

### 5. Deep-linked tab isolation without synthetic clicks
- Extract `activateTab(target, config)` in both `libs/blocks/tabs/tabs.js` and `libs/c2/blocks/tabs/tabs.js` and call it directly from `configTabs()` for `?tab=`, custom `?<id>=`, and `active-tab` / `sessionStorage` restoration instead of calling `.click()`.

### 6. Merch block `viewblock` tracking
- Set `data-block-name` and `data-block-status="loaded"` on `merch-card-collection-autoblock` (`div.collection-container`), `mas-compare-chart-autoblock` (`div.mas-compare-chart-container`), standalone `merch-card-autoblock`, `merch-card`, and `merch-whats-included`.
- Re-notify `[data-block-status="loaded"]:not(div)` once when `helix-rum-enhancer` finishes loading (`observeCustomElementBlocksForRUM()`) so `blocksMO` observes non-`<div>` custom elements that finished loading before enhancer boot.

### 7. Browser User Timings vs buffered OpTel timings
- Do not emit browser User Timing entries (`performance.mark` / `performance.measure`) as custom OpTel checkpoints. Rely on buffered `cwv-lcp` for render timing and buffered `loadresource` (if explicitly allowlisted later) for network duration.

## Rationale

- **Embedded `samplerum.js` vs `rum-standalone.js`:** `rum-standalone.js` derives `window.RUM_BASE` from `document.currentScript.src`'s origin, which on `www.adobe.com` would hit `https://www.adobe.com/.rum/*` (Akamai `403`). Loading `rum-standalone.js` remotely would also add a cross-origin fetch for 100% of visitors and break ES module imports. Keeping `samplerum.js` embedded matches `aem-boilerplate` while `helix-rum-enhancer@^2` still auto-updates remotely.
- **`loadPostLCP()` vs `delayed.js`:** Calling `sampleRUM.enhance()` in `loadPostLCP()` matches `aem-boilerplate`, avoids the `3s + 2s` double delay on `cwv.js`, captures fast clicks/experiments/audiences, and lets `<merch-card-collection>` record `viewblock` at its true card-ready time instead of enhancer boot time.
- **Suppressing `loadresource` in `samplerum.js` vs forking `helix-rum-enhancer`:** Because `helix-rum-enhancer` routes `loadresource` through `window.hlx.rum.sampleRUM('loadresource', ...)`, filtering in `samplerum.js` eliminates ~75-85% of beacons (~83% of bytes) before `trackCheckpoint()`, `maxEvents`, or `sendBeacon()` run, with zero enhancer fork to maintain.
- **Direct `activateTab()` vs `.click()`:** Synthetic `.click()` bubbles an untrusted `MouseEvent` (`isTrusted: false`) to `document`, causing `helix-rum-enhancer` to record `click` + `bot:untrusted` and corrupt `checkpoint!=click` queries.
- **Block/collection-level `viewblock`:** Marking `div.collection-container` emits 1 `viewblock` per collection instead of 30+ per-card beacons.

## Consequences

### Positive

- Captures short page views (`top` in `loadArea()`) and early errors across `da-cc`, `da-dc`, and all Milo sites without regressing LCP.
- Cuts per-pageview OpTel POST volume on plans pages from ~50 beacons (~12.1 KB) to ~15 beacons (~2.6 KB) while preserving `missingresource`, `cwv`, `viewblock`, `click`, `experiment`, `audience`, `consent`, `a11y`, and `utm`.
- Enables side-by-side CWV comparison across M@S markets (`mas-*`), Target/AJO tests (`tgt-*`, `ajo-*`), MEP promos/segments (`promo-*`, `mep-*`), and visible/deep-linked tabs (`tab-*`) with zero synthetic `bot:untrusted` clicks.

### Costs and risks

- Raising default sampling from 1% to 5% increases event volume ~5x; suppressing `loadresource` offsets most of that growth, though `www.adobe.com` may still trigger automatic hourly downsampling during traffic peaks.
- Milo-specific adjustments in `libs/utils/samplerum.js` (default weight `20` plus `20`/`default` keys in `rateValue`, `?optel=` precedence, `loadresource` filter) must be preserved when syncing future `helix-rum-js` releases.
- Numeric `pageperf-rate` values have inverse scales between Lana (percentage) and OpTel (collector weight), so pages already setting numeric `pageperf-rate` should migrate to named rates or explicit `rum-rate`.
- On the 5% sampled visits of M@S plans pages where cards hydrate after `loadPostLCP()`, fetching the enhancer scripts overlaps slightly with async card hydration; 95% of visitors pay zero cost.
- `mas-<lang>-<country>` encodes detected commerce country and remains subject to `#optel-explorers` / privacy review (isolated to `trackMasRumAudience` in `libs/blocks/merch/merch.js` if adjustment is needed).
- Granular LCP/CLS leaf attribution (replacing bare `"merch-card"` with specific slot labels via `data-rum-source`) and optional allowlisted commerce API `loadresource` timings (`/mas/io/fragment`, `/web_commerce_artifact`) remain separate follow-ups.

## References

- [ADR KNOW-0000](https://github.com/Adobe-acom/core/blob/main/decisions/knowledge/KNOW-0000-record-decisions-as-adrs.md)
- [ADR KNOW-0001](https://github.com/Adobe-acom/core/blob/main/decisions/knowledge/KNOW-0001-adr-repository-topology.md)
- [ADR CODE-0001](https://github.com/Adobe-acom/core/blob/main/decisions/code/CODE-0001-reference-adrs-not-tickets-in-code-comments.md)
- [AEM Operational Telemetry](https://www.aem.live/docs/operational-telemetry) and [Developer Guide](https://www.aem.live/developer/operational-telemetry)
- [`adobe/helix-rum-js`](https://github.com/adobe/helix-rum-js), [`adobe/helix-rum-enhancer`](https://github.com/adobe/helix-rum-enhancer), [`adobe/helix-rum-collector`](https://github.com/adobe/helix-rum-collector), [`adobe/helix-rum-bundler`](https://github.com/adobe/helix-rum-bundler)
- Milo PR [#7377](https://github.com/adobecom/milo/pull/7377)
