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

## Before and after every run: `learnings.md`

`learnings.md` (next to this file) is the skill's memory: what past runs got wrong and how to avoid it.
**Read it before you start a run.** After a run that taught something (a false verdict, a wasted run, a
flag that didn't do what it says, a page that was hard to build), **add a dated entry** in its format. When
a fix in code retires an entry, mark it `fixed in <commit>` rather than deleting it, so the next reader
knows old reports can still carry the symptom. Promote a learning that holds for every run into this file
and point the entry at it.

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
   A PR's test page often shows only what already existed: on #7236 the 23-chart page had no `bar-line`
   chart, so it read neutral, while the built `bar-line` page showed LCP +2.5 s on mobile.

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
  scenarios together missed one: that logic never ran. This is checked after the first viewport's
  warm-ups, before any measured load, so a bad `--changed` range costs a minute, not a viewport.

A site page with `?milolibs=local` can author blocks that live in the site's own code, not in Milo (bacom's
`breadcrumbs`, `card-horizontal`). They never load from localhost on either side: excuse them with
`--allow-unloaded`, which also stops the run waiting for them on every load.

A changed file that only loads on interaction (say `modal.css`) can be excused with
`--allow-unexercised <path>` (repo-relative, with or without the leading `/`; a folder such as
`libs/c2/blocks/forge-tag-cta/` excuses everything under it), once you've checked that it's off the load path. Say why in the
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
| `--runs` | 5 | Loads per side per viewport. |
| `--warmup` | 1 | Discarded loads per side per viewport first, so CDN and disk caches are warm on both sides. |
| `--viewports` | `mobile,tablet,desktop` | Profiles in `lib/profiles.mjs`. |
| `--no-scroll` | scroll on | Skip the scroll-to-bottom pass (lazy sections, sticky elements). |
| `--block` | none | Hosts aborted on BOTH sides. Use it for a third party that hangs from your network (`geo2.adobe.com` times out after about 5 s off VPN and gates FCP). Say so in the writeup. |
| `--federal` | `same-origin` | Federal content (`getFederatedContentRoot`: gnav, icons, footers) comes from `main--federal--adobecom.aem.*` on localhost and `*.aem.*`, but from the page's own origin on production (`www.adobe.com/federal/...`). By default each federal URL is fetched once and replayed under the same throttle, with no extra connection, so a change that starts loading federal content isn't charged a cross-origin cost production never pays. Use `as-is` to measure the preview hosts; the report says which mode ran. |
| `--changed <range>`, `--repo <dir>` | none | The change under test (`git diff` range, run in `--repo`, the after side's checkout). Requires every changed `libs/` JS or CSS file to be requested on the after side. |
| `--expect-request <paths>` | none | Comma-separated URL paths that must be requested on the after side — the same proof as `--changed` when there is no checkout (remote mode). One of the two is required; `--no-changed` waives it and the report says the change was not asserted. |
| `--allow-unloaded`, `--allow-unexercised` | none | Comma-separated block names or paths excused from the block and changed-code checks. Only for what is provably off the load path; disclose it. |
| `--rerender <dir>` | | Rebuild report.md/json from a saved `runs.json` without measuring. |
| `PERF_SAVE_TRACE=<prefix>` | | Env var: keep every Chrome trace (open it in DevTools → Performance). |

**Time:** about 36 loads per scenario. A light page takes 8–12 minutes; a heavy one (dozens of blocks, about
a minute a load on mobile) takes 30 minutes or more. Start it in the background and keep working. Check
`uptime` first: a load average far above the core count widens the jitter (the report records it as
`meta.host`). To settle one doubtful cell, rerun only it: `--scenarios` with that one scenario and
`--viewports <that one>` (about 10 minutes even on a heavy page).

URLs are compared with the measured page itself as `{page}` (so two differently named test files are one
document), the side's Milo origin as `{milo}` and the page origin as `{site}`. Cache
busters and `milolibs`/`martech` are dropped. Stacks compare the top three frames as
`function@url`, without line numbers, so a line shift alone isn't a change.

## Step 3: read the verdict

The call is yours. Read the per-load values (min–max in the details), the request stacks and the diff, and say
how sure you are. A green or red that the code explains (the PR removes the request, adds the import) is real;
one the code doesn't explain, close to the floor or from a busy host, is jitter: say so, or rerun just that cell
(above).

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
| Requested twice | one load requests the same file (type and path) under two URLs; the first is aborted (`net::ERR_ABORTED`) or downloaded and unused; in ≥ half the after loads, < half the before loads | regression; its second URL is not counted as a new request |

Under the tables, **What to change** names the likely cause from the evidence alone:

- **X is requested twice**: Milo (usually `loadLCPImage`) requests a file, then code changes the element's
  `<source>`s or `src`, and the browser requests the new URL (the first is cancelled or downloaded unused).
  The cost is the late start, not the new file's size: on #7281 the LCP image arrived ~475 ms later on
  mobile, which was all of a +324 ms LCP (the rest hid in the wait for first paint), while the larger file
  cost ~17 ms. Fix: choose the rendition before `loadLCPImage` runs; skipping images Milo already
  requested (`loading="eager"`, `fetchpriority="high"`) also works, but then the change never reaches the
  LCP image. The bullet says both. A file that grew while its width shrank is the clean evidence for a
  dropped parameter; the bullet separates those viewports from ones where the width grew too.
  "Renamed or moved" entries are marked "another file, not the LCP image" when they aren't it, since a
  second image in the same section can grow by the same amount and look like the LCP file.
- **The new URL drops X**: the second URL lost a query parameter the base had (on #7281 `optimize=medium`)
  and the LCP file grew. Keep the base's parameters; the report says the effect was not measured.

- **LCP waits on X**: a new request started by code (it has a JS stack), finishing within 120 ms of LCP
  in at least half the loads. It names the block and the outermost block function that started it.
  Usually it means `init` awaits something LCP doesn't need, such as an icon or a config. Render first and
  let it fill in, with its box reserved.
- **Block adds N requests LCP doesn't wait on**: move them later (`await import()` on demand, after LCP,
  `delayed.js`).
- **Preconnect**: only ever for cross-origin hosts the base never contacted. Federal hosts under `--federal as-is` are called
  out as same-origin on production, so a preconnect won't help there.
- **CLS / TBT**: the top new shift source or the script whose long-task time grew.
- **Block ready later**: what `init` now awaits before it returns. Render first, fill in afterwards.
- **The LCP element is now X**: LCP rose because new content became the largest element and paints late
  (on #7236 a paragraph added after echarts rendered). Render it with the block's first paint, before any
  awaited library or data, or keep it smaller than the old LCP element.
- **A new variant imported statically** (from the diff, not generated): every instance of the block pays for it. Load it with `import()`
  only when the variant is on the page.

Each viewport's dropdown opens with **Where the LCP time went**: the LCP request's start, its download time
(with the file size), the paint after it arrived, and when the image arrives. Read it before blaming a
bigger file: a request that starts later is a scheduling problem (refetch, lazy loading, a script choosing
the URL), not a bytes problem. When the image arrived before first paint on the base, LCP equalled FCP
there, so a later arrival costs LCP only what passes that paint; the line says so.

Table cells: 🔴/🟢 past the noise limit, with "borderline" when a timing's min–max ranges still overlap
(likely, not certain); ⚪ within jitter, with its delta when it is not zero.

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

`report.md` is the PR comment, a fixed template. Every part is generated except one paragraph:

1. `## <dot> Performance: <VERDICT>`
2. **Why** (between `<!-- perf:why … -->` and `<!-- /perf:why -->`): the only prose you write.
3. One dot table per scenario.
4. **What to change**: the suggestions (omitted when there are none).
5. One collapsed `<details>` per viewport. Its summary is the dot (🟡 when the only move is borderline),
   the LCP change if LCP moved (else every metric that moved, or "no metric change"), and "LCP image
   requested twice" when it is. It contains Where the LCP
   time went, the before/after table, the LCP element, requests that are requested twice, new or gone
   before LCP, stacks, long tasks and layout shifts.
6. A collapsed **Setup and method**.

The report drafts the Why paragraph from the evidence. Replace it with two to four plain sentences that
follow this order:

- **What moved**: the metric, the viewport and the scenario. Say "on this page" and never claim more about
  the PR than was measured.
- **Why**: the mechanism, from the code and Where the LCP time went (for example, a restart rather than
  bytes). Name the changed file.
- **So what**: intended or not, which side wins for a trade-off, and whether it blocks.

Keep it to two or three sentences. Fixes belong in What to change, not here. Don't restate the table's
numbers beyond the one or two that carry the story, keep "borderline" where
the table says it, and say when the PR's intent and the measurement disagree (on #7281 the "larger
images" option picked a smaller width on tablet and desktop). No arrows or em dashes in the paragraph.

Don't edit the rest by hand. Put the paragraph in a file and render it into the slot:

```sh
node .agents/skills/milo-perf-verify/perf.mjs --rerender tmp/perf/prNNNN --why tmp/perf/prNNNN/why.md
```

Disclose `--block` hosts, local mode and any test page you built in the Why paragraph or as a link.
Then post the comment:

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
- `learnings.md`: what past runs taught; read before a run, append after one.
- Output: `runs.json` (every load, raw), `report.json` (comparison), `report.md` (writeup).
