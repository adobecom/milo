---
name: milo-perf-verify
description: >
  Before/after performance check for ANY Milo PR, both ways: what got better and what got worse
  (LCP, CLS, TBT, requests and KB before LCP, when the changed block is ready) on mobile, tablet
  and desktop, for every scenario the diff targets, building test pages when none exists. Interleaves
  cold loads on the base and the PR under Lighthouse-style throttling and writes a short GitHub-ready
  report.md: an IMPROVED / NEUTRAL / WATCH / REGRESSION / TRADE-OFF verdict, one dot table per scenario
  (green better, red worse, white within jitter) and what to change. Use for "perf check this PR",
  "does this make it faster", "did we add CLS", "any new requests before LCP", "milo-perf-verify",
  or as the perf step of a review.
  Pair with milo-local-testpage when no page exercises the change, and with milo-perf-short
  to film the result.
---

# Milo performance verification

Every Milo PR changes code that runs on many consumer sites. The check answers **both** what the PR
makes better and what it makes worse; a perf PR that shows "no change" usually means the run never hit
the case it fixes. It asks:

0. **LCP and block ready:** is the page's largest paint, or the changed block's `init`, earlier or later?

1. **CLS:** does the page shift more, on mobile, tablet or desktop, during load or while scrolling?
2. **Requests before LCP:** is anything new fetched before the largest paint, which competes with it?
3. **TBT:** is there more main-thread blocking (tasks over 50 ms after FCP)?
4. **Code paths ("stack traces"):** for the requests both sides make, did the JS stack that
   starts them change? Did any script's share of the long tasks change?

`perf.mjs` answers all four by comparing **the same page, measured the same way**, before and
after the change. It never scores a page against an absolute budget. Lab numbers on a laptop are
only meaningful as a delta.

## Step 1: pick the scenarios the change targets

Read the diff first and list the cases it changes, then measure each one as its own scenario. A PR that
only acts on a deep link (`?tab=`), a block variant, a flag, a query parameter or a viewport shows
nothing on the default page. Measuring only the PR's one Test URL is how a 5 s LCP win gets reported as
"neutral". For each scenario, in order:

1. the PR's Test URLs (every pair, not the first);
2. the same pages in the state the code targets: the deep link, the variant class, the param;
3. an unchanged case the code also runs (the default tab, an existing block variant), so a win in one
   place doesn't hide a cost in another;
4. **no page covers a case:** build it with **milo-local-testpage** (from the PR's test mocks, or your own
   markup) so the result is predictable, and measure in local mode. Say in the comment that you built it.

Put them in a scenarios file and pass `--scenarios`:

```json
[
  { "name": "Plans, default tab", "page": "https://main--da-cc--adobecom.aem.live/creativecloud/plans" },
  { "name": "Plans, ?tab=plan-2", "page": "https://main--da-cc--adobecom.aem.live/creativecloud/plans?tab=plan-2" },
  { "name": "Built: bar-line chart", "before": "http://localhost:6471/tmp/perf/x.html", "after": "http://localhost:6472/tmp/perf/x.html" }
]
```

`page` entries take the `--milolibs-*` / `--local-*-port` flags; `before`/`after` entries are used as is.
Don't mix remote and local scenarios in one run. "Block ready" is measured for the blocks named by
`--ready-blocks` (default: the blocks whose `libs/blocks/<x>/` files the PR changes).

The check is worthless when a scenario doesn't load what the PR changed. Say which code is under test
and the run enforces it — `--changed <range>` with `--repo <after checkout>` (from the diff), or
`--expect-request /libs/.../x.js,/libs/.../x.css` (the URLs, which also works in remote mode where
there is no checkout). One of the two is **required**; `--no-changed` skips the proof and stamps the
report *changed code not asserted*, which is a statement about the page, not about the PR. After
each warm-up load the run stops as **not measurable** (exit 2) when:

- a block on the page was refused (`data-failed`: a C1 block on a C2 page) or never loaded (no
  `data-block-status="loaded"`), on either side;
- a scenario requested none of the changed or expected `libs/` files on the after side, or the
  scenarios together missed one: that logic never ran.

A changed file that only loads on interaction (say `modal.css`) can be excused with
`--allow-unexercised <path>`, once you've checked that it's off the load path. Say why in the
writeup. The report lists the page's blocks and what was exercised.

Sources, in order:

- The PR body's test URLs. Prefer `.aem.live` over `.aem.page`: `.page` hosts usually answer 401
  without a login cookie, and the harness has none.
- A nala spec for the block (`nala/blocks/<block>/*.spec.js` lists its test paths).
- Milo's docs pages: `https://main--milo--adobecom.aem.live/docs/library/blocks/<block>`.
- **None of them loads the block, or the page authors an old block name:** build a local test page
  with the **milo-local-testpage** skill, and measure in local mode (below).

Gotchas seen in practice:

- When building a page with `milo-local-testpage --html`, pass **block** markup (`<div class="my-block">…`),
  not a section wrapper. `section > div > block` nests the block one level too deep and it silently never
  decorates — no error, just no `data-block-status`, and the run then exits 2 as not measurable. A fixture
  written as `<main><div class="section"><div class="block">…` needs the `<main>` **and** the `section`
  wrapper stripped; `perf.mjs` will tell you the block did not load, but not why.
- On a C2 page (`<meta name="foundation" content="c2">`) only names listed in `C2_BLOCKS`
  (`libs/utils/utils.js`) load from `libs/c2/blocks/`. A page that authors `blog-header` when the
  block is `forge-blog-header` loads nothing, silently. A 404 for `<page-dir>/undefined.js` is the tell.
- Add `martech=off` unless martech is what the PR changes. It removes the biggest source of noise.

## Step 2: run it

All commands run from the milo repo root (Playwright comes from milo's `node_modules`).

**Remote mode** (both sides published as branches; the consumer page picks Milo via `?milolibs=`):

```sh
node .agents/skills/milo-perf-verify/perf.mjs \
  --page "https://main--da-bacom--adobecom.aem.live/some/page" \
  --milolibs-before stage --milolibs-after <pr-branch> \
  --label-before stage --label-after "PR #NNNN" \
  --out tmp/perf/prNNNN
```

`--milolibs-*` takes a branch on adobecom/milo, or `branch--milo--<owner>` for a fork. The
consumer's head script turns it into `https://<branch>--milo--adobecom.aem.live/libs`.

**Local mode** (a local test page, or an unpushed change). Use one worktree per side, each
serving the same page from its own port:

```sh
git worktree add --detach ../milo-before <base-branch>
git worktree add --detach ../milo-after  <pr-branch>
# same test page in both: tmp/ is gitignored and aem up serves it raw
(cd ../milo-before && npx aem up --port=6471 --no-open --livereload=false) &
(cd ../milo-after  && npx aem up --port=6472 --no-open --livereload=false) &
node .agents/skills/milo-perf-verify/perf.mjs \
  --before "http://localhost:6471/tmp/perf/<page>.html?martech=off" \
  --after  "http://localhost:6472/tmp/perf/<page>.html?martech=off" \
  --block geo2.adobe.com --out tmp/perf/prNNNN
```

For a consumer page with `?milolibs=local`, pass `--page <url> --local-before-port 6471
--local-after-port 6472`. Both sides then ask for `localhost:6456`, and each side's requests to it
are routed to its own port. Both sides go through the same interception.

**Never compare a remote side with a local side.** CDN and localhost latency differ by more than
any change you're looking for.

Options:

| Option | Default | Use |
|---|---|---|
| `--scenarios <file.json>` | one scenario from `--page` / `--before` `--after` | The scenarios (Step 1). |
| `--name` | `Test page` | The single scenario's name. |
| `--ready-blocks a,b` | the changed blocks | Blocks whose ready time (`data-block-status="loaded"`, after `init`) is a row of the table. |
| `--thorough` | quick | 5 loads per side per viewport, a warm-up per viewport, the slow scroll pass, no escalation. Only when the quick run's verdict rests on cells you can't call (below). |
| `--runs`, `--max-runs` | 2, 5 | Quick: loads per side per viewport, and the most a deciding cell is raised to. |
| `--warmup` | 1 | Discarded loads per side first (quick: per scenario; thorough: per viewport), so CDN and disk caches are warm on both sides. |
| `--viewports` | `mobile,tablet,desktop` | Profiles in `lib/profiles.mjs`. |
| `--no-scroll` | scroll on | Skip the scroll-to-bottom pass (lazy sections, sticky elements). |
| `--block` | none | Hosts aborted on BOTH sides. Use it for a third party that hangs from your network (`geo2.adobe.com` times out after about 5 s off VPN and gates FCP). Say so in the writeup. |
| `--federal` | `same-origin` | Federal content (`getFederatedContentRoot`: gnav, icons, footers) comes from `main--federal--adobecom.aem.*` on localhost and `*.aem.*`, but from the page's own origin on production (`www.adobe.com/federal/...`). By default each federal URL is fetched once and replayed under the same throttle, with no extra connection, so a change that starts loading federal content isn't charged a cross-origin cost production never pays. Use `as-is` to measure the preview hosts; the report says which mode ran. |
| `--changed <range>`, `--repo <dir>` | none | The change under test (`git diff` range, run in `--repo`, the after side's checkout). Requires every changed `libs/` JS or CSS file to be requested on the after side. |
| `--expect-request <paths>` | none | Comma-separated URL paths that must be requested on the after side — the same proof as `--changed` when there is no checkout (remote mode). One of the two is required; `--no-changed` waives it and the report says the change was not asserted. |
| `--allow-unloaded`, `--allow-unexercised` | none | Comma-separated block names or paths excused from the block and changed-code checks. Only for what is provably off the load path; disclose it. |
| `--rerender <dir>` | | Rebuild report.md/json from a saved `runs.json` without measuring. |
| `PERF_SAVE_TRACE=<prefix>` | | Env var: keep every Chrome trace (open it in DevTools → Performance). |

**Quick is the default** and takes a few minutes: 2 loads per side per viewport, one warm-up per side per
scenario, then **one escalation round**: a scenario × viewport cell is raised to 5 loads only when it decides
the verdict (dropping its near-floor dots or its one-load request findings, or turning a near-floor ⚪ into its
sign, would change the PR's verdict or that scenario's verdict). Every other cell stays at n = 2. The report
lists what was re-measured. On a heavy page (dozens of blocks, ~1 min a load on mobile) quick still takes
15–20 minutes; check `uptime` first, since a busy host widens the jitter.
`--thorough` (about 36 loads per scenario, 8–12 minutes each) is for when the verdict still hangs on a cell
you can't call from the evidence. Start it in the background and keep working.

**One measurement per machine at a time.** CPU throttling is relative to the host, so two runs at once
(or a run beside a build) slow each other unevenly and the same code measures differently. `perf.mjs`
takes a machine-wide lock (`$TMPDIR/milo-perf-verify.lock`) and later runs wait for it, so queuing several
PRs is safe. A lock whose owner has died is taken over. The report records the host's load average and a
hash of the skill's code. Load above half the CPUs is flagged. Run the skill from the PR branch's copy,
not a stale one, and compare reports only when they carry the same hash.

## What it measures

| Profile | Viewport | CPU | Network |
|---|---|---|---|
| mobile | 412×915 @2x, touch, Android UA | 4× | 1.6 Mbps, 150 ms RTT (Lighthouse mobile) |
| tablet | 820×1180 @2x, touch | 2× | 10 Mbps, 40 ms |
| desktop | 1440×900 @1x | 1× | 10 Mbps, 40 ms (Lighthouse desktop) |

Each load uses a fresh browser context with service workers blocked:

- In-page `PerformanceObserver`s (installed before any page script) record LCP with its element,
  layout shifts with their source elements and rects, FCP, and `longtask` entries.
- CDP `Network.*` records every request with its start time on the page clock and its
  **initiator stack**.
- A Chrome trace (`devtools.timeline`) gives the main-thread tasks. Each long task is attributed
  to the functions (`fn @ file`) and rendering steps (Layout, style recalc and so on) inside it.

The load window ends when the network has been quiet for 2 s, and at least 4.5 s after navigation,
so Milo's delayed phase (`libs/scripts/delayed.js`, about 3 s after LCP) is inside it. A quiet
network is not a settled page, though: decoration is CPU work and starts after the last request, so
the window also holds until the page's authored blocks carry `data-block-status` (at most 6 s more,
then it says `quiet-undecorated` instead of measuring an empty page). Then the page is scrolled to
the bottom and shifts are collected again ("with scroll").

Definitions:

- **CLS**: the web-vitals session-window score (gaps under 1 s, windows up to 5 s), ignoring shifts
  after input.
- **TBT**: the sum over long tasks of (time after FCP − 50 ms), within FCP and the end of the load window.
- **Before LCP**: the request started before the final LCP entry's `startTime`.

URLs are compared with the side's Milo origin as `{milo}` and the page origin as `{site}`. Cache
busters and `milolibs`/`martech` are dropped. Stacks compare the top three frames as
`function@url`, without line numbers, so a line shift alone isn't a change.

## Step 3: read the verdict

With n = 2 the numbers are a sketch; the call is yours. Read the per-load values (min–max in the details), the
request stacks and the diff, and say how sure you are. A green or red that the code explains (the PR removes
the request, adds the import) is real at n = 2; one the code doesn't explain, at the floor, is jitter: say so,
or rerun that scenario with `--thorough`.

Every table cell is the PR's median with a dot: 🟢 better and 🔴 worse, both beyond jitter, ⚪ within
jitter (≈). Jitter is the noise limit below; requests and KB before LCP also need the two sides' min–max
ranges not to overlap. A scenario takes its worst dot, the PR its worst scenario:

| Verdict | When |
|---|---|
| 🟢 IMPROVED | something is green, nothing is red or watch |
| ⚪ NEUTRAL | everything within jitter |
| 🟡 WATCH | nothing red, but the LCP element changed or loads errored |
| 🔴 REGRESSION | something is red, nothing green |
| ⚠️ TRADE-OFF | green and red together: say in the comment which wins for users |

| Finding | Rule | Level |
|---|---|---|
| LCP or block ready moved | Δ median > max(100 ms, 5 %, IQR) | improvement / regression |
| CLS (load or with scroll) moved | Δ median > max(0.01, IQR) | improvement / regression |
| TBT moved | Δ median > max(30 ms, 10 % of before, IQR) | improvement / regression |
| Requests / KB before LCP moved | Δ > max(1 request or 5 KB, IQR), ranges don't overlap | improvement / regression |
| New request before LCP | in ≥ half the after loads, < half the before loads — and **not** requested by both sides | regression |
| A request both sides make crossed LCP earlier | present in ≥ half the loads on both sides; only its position moved | info (an effect of LCP moving, not a cause) |
| At the LCP line | both sides make it and its median start is within ±100 ms of LCP on both | info, never counted as new, removed or crossed: which side of LCP it lands on is chance |
| LCP element changed | most common element differs | watch |
| Renamed or moved file | same type, same file name, or same JS initiator and size ±5 % | info, not a new request |

Under the tables, **To make it neutral or better** names the likely cause from the evidence alone:

- **LCP waits on X**: a new request started by code (it has a JS stack), finishing within 120 ms of LCP
  in at least half the loads. It names the block and the outermost block function that started it.
  Usually it means `init` awaits something LCP doesn't need, such as an icon or a config. Render first and
  let it fill in, with its box reserved.
- **Block adds N requests LCP doesn't wait on**: move them later (`await import()` on demand, after LCP,
  `delayed.js`).
- **Preconnect**: only ever for new cross-origin hosts. Federal hosts under `--federal as-is` are called
  out as same-origin on production, so a preconnect won't help there.
- **CLS / TBT**: the top new shift source or the script whose long-task time grew.
- **Block ready later**: what `init` now awaits before it returns. Render first, fill in afterwards.

Requests that were already made and are only before LCP now, because LCP moved later, are effects, not
causes, so they never produce a suggestion. These are hints to check against the code, not findings.

Then work through the report:

- **New before LCP**: each entry names the stack that started it. The fix is usually to import it
  on demand (`await import()` on the interaction), move it to `delayed.js`, or lazy-load it
  (`loading="lazy"`, IntersectionObserver).
- **No longer before LCP / "still requested, but after LCP now"**: an improvement. Say so in the PR.
- **At the LCP line**: noise, not a finding. The request starts within 100 ms of LCP on both sides, so
  the half-the-loads rule flips it between reruns of the same code. Don't report it either way.
- **Initiator stacks changed**: the same URL is now started by different code. It's expected when
  the PR refactors that path; otherwise it's a hint the change reaches further than intended.
- **Long-task work that changed**: per-script milliseconds inside long tasks, averaged per load.
  This is what to look at when TBT moves.
- **Layout-shift sources**: the elements that moved, by phase. For a new source, check reserved
  space (`aspect-ratio`, `min-height`), font swaps, and content inserted above the fold after load.

A regression the PR intends (a new above-the-fold image that is the LCP, say) is fine. Name it in
the PR rather than leaving it to be discovered.

## Step 4: review → fix → re-measure

When the PR gets a fix for a finding, measure the fix head against the same base with the same flags as
the run that found it (page, `--block`, `--federal`, viewports), then compare the two reports:

```sh
# was: base vs the reviewed head; now: base vs the fix head (re-point the after worktree to the fix)
node .agents/skills/milo-perf-verify/fixcheck.mjs --was tmp/perf/prNNNN-<head> --now tmp/perf/prNNNN-<fix> \
  --label-was <head> --label-now <fix> [--direct tmp/perf/prNNNN-head-vs-fix]
```

It writes `fixcheck.md` and `fixcheck.json` into the `--now` folder (or `--out`). `fixcheck.md` is short
on purpose:

- the outcome: effective, effective with new findings, partly effective, not effective, or nothing to fix;
- a table of LCP, FCP, TBT and CLS per viewport, base → fix (medians from the now run);
- at most three one-sentence points, most severe first: what got worse, what is still open (and what to do
  about it), a CLS over 0.1 that the base has too (with the element that shifts most), and what the
  fix resolved, with the was → now delta.

A finding is resolved when its now-delta is within the same noise limit the verdict uses. A request still
before LCP says whether LCP still waits on it. Requests that are before LCP only because LCP moved never
count. The per-request outcomes are in `fixcheck.json`, not the comment.

It compares the first scenario of each run; for a multi-scenario run, re-measure the scenario that found the issue as its own run (`--name`).

It refuses two reports that differ in federal mode, blocked hosts, page path or profiles; exit 2 means
they are not comparable. `--direct` adds an optional head-vs-fix run, shown as its own row. Exit 1 means
not effective or partly effective, otherwise exit 0. Post `fixcheck.md` as a reply to the review comment
that raised the finding.

## Step 5: post it

`report.md` is the PR comment. It is short on purpose: the verdict, a few sentences, one dot table per
scenario, what to change, and everything else collapsed. Before posting, **replace the draft sentences**
under the heading with two or three plain ones of your own:

- what is better and what is worse, with the scenario and viewport (say "for these scenarios"; never claim
  more about the PR than was measured);
- the cause, from the code and the evidence;
- for a trade-off, which side matters more for users, and why.

Disclose `--block` hosts, local mode and any test page you built (link it or attach the HTML). Then:

```sh
gh pr comment <N> -R adobecom/milo --body-file tmp/perf/prNNNN/report.md
```

To film the result, run **milo-perf-short** on the same output folder.

## Files

- `perf.mjs`: the CLI (interleaving, warm-ups, output).
- `lib/profiles.mjs`: device profiles, throttling, the local-libs route.
- `lib/measure.mjs`: one cold load (observers, CDP network, trace, long-task attribution).
- `lib/report.mjs`: the comparison, the verdict, report.md and the suggested fixes.
- `lib/host.mjs`: the machine-wide run lock, the host load and the skill-code hash recorded in each report.
- `fixcheck.mjs`, `lib/fixcheck.mjs`: the review → fix → re-measure comparison.
- Output: `runs.json` (every load, raw), `report.json` (comparison), `report.md` (writeup).
