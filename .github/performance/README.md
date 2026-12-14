# Per-PR performance checks

Measures the [MVP pages](config.js) and demo pages that load the code a pull request changes,
before and after the change. Only regressions and incomplete checks get a pull request comment;
passing or skipped checks are silent and remove this check's obsolete comment. Design:
[discussion #393](https://github.com/orgs/adobecom/discussions/393) (MWPW-213684). The pages are
measured with [adobecom/perf-tools](https://github.com/adobecom/perf-tools) (perf-ab) at the commit
pinned in the workflow (`PERF_TOOLS_REF`).

## How a check runs

A pull request shows a single **Performance check**
([`performance-check.yaml`](../workflows/performance-check.yaml)). It starts
[`performance-measure.yaml`](../workflows/performance-measure.yaml) on the base branch, waits for
it and takes its result. The measuring jobs below run on the base branch's commit, so they do not
appear among the pull request's checks; the check's summary links to them.

| Job | What it does |
| --- | --- |
| Find affected pages | Lists the `libs/` files the pull request changes since it branched from the base branch, reads demo pages from the description and loads every MVP and demo page once per device (production, `martech=off`) to record the `/libs/` files it requests. Desktop can request other files (Acrobat desktop loads `lenis` and `lana.js`, mobile does not), so each page and device is matched separately. Pages that request a changed file on a device are measured on that device. Saves the before and after versions of the files to swap. |
| Measure (three jobs per page and device) | perf-tools loads the production page with `martech=off` in 10 counterbalanced cold pairs (AB, BA…), a fresh Chrome and profile per load, and invalid loads retried. Mobile uses Lighthouse 13.6.0 mobile defaults with real DevTools throttling (Slow 4G, 4× CPU); desktop uses Lighthouse's desktop preset (1350×940, no CPU slowdown). The 10 pairs are split between 3 parallel jobs (pairs 1, 4, 7, 10 / 2, 5, 8 / 3, 6, 9), like perf-tools' own one-job-per-pair Actions mode. Pairs keep their numbers, so 5 still load before first and 5 after first, and both loads of a pair always run on the same runner. Each job first makes one unmeasured load to absorb the slower first load of a fresh runner. perf-tools' proxy replaces the page's Milo files with the before or after versions, served from the runner. |
| Pick pages to re-measure | The jobs of each page and device are combined and tested together; pages that fail are measured again on new runners. |
| Re-measure | Same as Measure. |
| Report | A short PR comment only for failures/incomplete verification; the full report is always in the job summary. The PR head is checked before modifying feedback. |

- The plan summary and final report show exact uncompressed before/after Git source bytes for
  changed swappable text files, using the buffers already downloaded for substitution. Unchanged
  production-drift files are excluded. This is informational: not transfer size, page weight,
  pre-LCP attribution or proof of execution, and no new byte budget gates the pull request.
- Both sides run the pull request's base code, not production's: files that differ between
  production (`adobecom/milo` `main`) and the merge base are swapped in at their merge-base version
  on both sides, and the changed files at their merge-base (before) and pull request (after)
  versions. Content, other sites' code and third parties are production.
- Lighthouse HTML reports of pages that do not pass are kept as `perf-traces-*` artifacts for 7
  days, with the traces of the first two pairs (one in each order, from the first two jobs), so custom performance marks and
  the LCP element can be checked.
- After all timed loads finish, the existing Lighthouse reports are read for the LCP element,
  actual device profile and requests started before observed LCP. The workflow summary shows these
  diagnostics; measurement JSON keeps the per-load details. No observer or instrumentation is
  injected into the measured page.
- The tooling, thresholds and perf-tools version come from the base branch, so a pull request
  cannot change its own check. The check uses the base branch as it is when the check starts.
- Changes outside `libs/` (tests, docs, Nala, tooling) skip the check.
- Nothing is deployed: the files are read from git, so no branch needs to be served on aem.live.

## When a page fails

A gated metric regresses when **both** are true for the valid pairs:

1. the [Hodges–Lehmann estimate](https://en.wikipedia.org/wiki/Hodges%E2%80%93Lehmann_estimator)
   of the paired differences (the median of the averages of every two of them) is worse by more
   than `max(relative × median before, absolute)`;
2. a one-sided [Wilcoxon signed-rank test](https://en.wikipedia.org/wiki/Wilcoxon_signed-rank_test)
   on the paired differences gives p < 0.05 (exact distribution, tied ranks averaged).

Unlike the mean, the estimate is barely moved by a few outlier loads: one 26.6-second load among
loads of about 5.8 seconds made a page that was 15% slower look 16% faster on average. The report
shows medians and this estimate.

| Metric | Gates | Limit |
| --- | --- | --- |
| LCP | yes | +10% |
| CLS | yes | +0.005 |
| TBT | no, shown only | +20% and at least +50 ms |
| FCP | no, shown only | +10% |

- A page fails only when the same metric regresses in the first round **and** in the re-run.
- **Runner calibration:** a pair is dropped when either run's Lighthouse `benchmarkIndex` is below
  80% of the job's median, meaning the runner was unusually slow. Each gated metric needs at least
  7 finite pairs of its own, not just 7 completed loads. Zero differences are valid samples; missing
  informational TBT does not invalidate LCP or CLS.
- A missing gated metric is inconclusive, including during confirmation. An independently
  confirmed regression still fails even if another metric is incomplete.
- **Incomplete verification is not a pass.** Causes include too few usable metric samples,
  perf-tools errors, a missing confirmation, failed discovery, source-request metadata that could
  not be read, or changed files never requested in usable measurements. Unsupported and deleted
  files also leave verification incomplete, even when other changed files were measured.
- Confirmed regressions, missing demos and incomplete verification fail the performance Report
  job. The initial rollout excludes performance jobs from automatic stage-merge eligibility.

The p-value tests a positive shift against zero; it is not confidence that the true effect exceeds
10% or 0.005. Limits use unrounded estimates. Close to a limit, finite-sample noise can put the
estimate on either side: ten pairs cannot guarantee detection of every arbitrarily small crossing.

## Demo pages

Add a page with real content that uses the changed code to the pull request description:

    - Demo: https://www.adobe.com/<page>.html

- Production `*.adobe.com` pages, or published Milo pages on `https://main--milo--adobecom.aem.live`
  (for example under `/drafts/`). perf-tools swaps files only on the page's own host: other
  aem.live sites and stage hosts load Milo from another host, and `.aem.page` drafts are not
  published.
- Up to two demo pages. Editing the description re-runs the check.
- All measured demos gate as separate scenarios, even when an MVP requests the same file.
  File-request overlap cannot establish that the same changed function, block variant or state
  executes.
- If a swappable source changed, no MVP page loads the changed files and there is no demo page,
  nothing is measured and the pull request gets a short *Demo URL needed for performance checks*
  comment asking for a `Demo:` URL. This does not block a stage merge.
- Production only shows files that are released. When the pull request changes files that are not
  on production yet, demo pages are measured even if they do not request them.
  Coverage is checked against requests from usable after loads, not discovery or before loads
  alone: new imports can appear only after the PR files are swapped in.
- **New blocks** have no "before": publish a Milo page that uses the block. It is checked against
  the lab reference bands (median of the runs). CLS above 0.1 fails. LCP above 2.5 s and
  TBT above 200 ms are shown only, because throttled mobile LCP is above 2.5 s on most Adobe pages.

## What a pass means

A pass means no regression was detected under the configured navigation-only lab policy, not
that real-user Core Web Vitals are good. The report shows absolute CLS before/after as well as
the delta, so an unchanged poor baseline is not hidden behind a zero change.

INP is not measured, and the collected CLS does not cover later scrolling or interactions.
TBT is only an informational load-responsiveness proxy, not INP or a Core Web Vital. The LCP
2.5 s and CLS 0.1 references do not turn lab medians into a field verdict: Google's CWV assessment
requires real-user p75 LCP, INP and CLS, segmented by device. Region, consent, marketing scripts
and experiment states also need representative field coverage.

## Configuration

`config.js` holds the measured `devices` (`mobile` and `desktop`), pages, `martechOff`, metric
limits, green bands, pair counts (`pairs`, `minPairs`), the number of parallel jobs a page's pairs
are split between (`jobsPerPage`), runner calibration and the production repository. Each setting
is explained by a comment in the file.

- A job that fails or uploads nothing loses only its own pairs: losing a 3-pair job still leaves
  the 7 pairs a verdict needs; losing the 4-pair job makes the page inconclusive, never a pass.
- The CPU benchmark floor (`benchmarkIndexRatio`) compares each load with the median of its own
  job, because runners differ in speed; a whole job on a slower runner is not discarded.
- One job alone can never fail a page: 3–4 pairs cannot reach p < 0.05.

| Repository variable | Effect |
| --- | --- |
| `PERF_RUNNER` | Runner label, default `gh-hosted`. |

### Initial report-only rollout

`IGNORE_PERFORMANCE_CHECKS = true` in `../workflows/helpers.js` makes the stage merger and PR
reminder bot ignore the performance check, whether it fails or is still running. The check is
identified by its workflow file (`performance-check.yaml`): the check suites of that workflow's
runs for the pull request's commit are excluded, not checks with a given name. Change the boolean
to `false` only when stage merging should consider the check. Other checks, approvals, release
freezes and merge limits are unchanged.

Passing/skipped runs do not post PR messages. Confirmed failures update one compact comment:
`❌ Performance regression`, failing LCP/CLS rows, tested URLs and the workflow-run link.
Incomplete verification gets a brief warning instead of a false regression claim. Full metrics,
source sizes and diagnostics stay in the workflow summary and artifacts. An existing comment is
removed on recovery; a report skips feedback updates when its commit is no longer the PR head.

The check runs on every non-draft pull request against `stage` from an adobecom branch. Until
`performance-measure.yaml` is on `stage` (the pull request adding it), it passes without measuring.
Do not register it as a required branch-protection check.

## Requirements

- Runner access to `github.com` (git and perf-tools), `registry.npmjs.org`, the Chrome download
  (unless Chrome is installed), the measured pages and the third-party hosts they load.
- US runners. perf-tools warns when the page reports a non-US visitor (for example a cookie banner
  as LCP); the report shows the warning and records available document-geography metadata.
  This adapter uses `runLocal` on Actions, not perf-tools' native US remote workflow: US egress is
  not independently guaranteed by the adapter.
- Up to 102 measure jobs per round (15 MVP and 2 demo pages × 2 devices × 3 jobs); a change to
  shared code such as `utils.js` affects every page. Confirmation repeats the browser work for the
  failing pages and devices only. Desktop doubles the runner minutes; splitting the pairs adds
  one warm-up load and a few seconds of setup per job.
- Pull requests from forks get a read-only token, which cannot start the measurement, so they are
  not checked. Almost all Milo pull requests come from adobecom branches.

GitHub Actions cannot guarantee a five-minute deadline. With mobile and desktop and the pairs split
between three jobs, a [hosted positive control](https://github.com/robert-bogos/milo/actions/runs/49380747405)
on Acrobat, Business and Creative Cloud Pro took 23 minutes from start to comment, including
confirmation: finding pages 1.5 minutes, measuring 3–11 minutes per job, re-measuring 3–10 minutes.
A check without failures ends after the first round, about 13 minutes. Queueing is extra and
grows with the number of jobs.

Viable next steps are an authorized US execution integration with reserved capacity and parallel
pairs, or a separately agreed fast canary/static-budget gate with the full comparison asynchronous.
Dedicated capacity only removes queueing. None makes an uncompleted check a pass, and these
alternatives have not replaced the current coverage, sample counts or thresholds.

## Validation

Historical test pull requests on a fork (GitHub-hosted `ubuntu-latest` runners, November 2026)
added fixed delays calibrated from the pages' LCP. The following table is an offline regrade of
those saved measurements under the Hodges-Lehmann estimator, not a fresh run of every final
workflow revision:

| LCP slowdown | Estimated | Result on the 15 MVP pages |
| --- | --- | --- |
| 9% | +8.0% to +9.4% | all pass |
| 11% | +10.0% to +11.7% | all fail |
| 12% | +11.0% to +13.2% | all fail |
| 15% | +13.5% to +16.2% | 13 fail, 2 inconclusive (late Lighthouse protocol errors, now narrowly guarded) |
| 20% | +19.4% to +21.9% | all fail |

- Without an LCP change (69 page rounds), the estimate was −0.9% to +0.7% and no page failed on
  LCP. These controls are comfortably below the limit; they do not establish detection power
  immediately above it. A 5% `metrics.lcp.relative` would not have failed any of them.
- A 6 px layout shift late in the load (CLS +0.006 to +0.007) failed the 6 pages with a low CLS.
  On the other 9 it fell outside the page's largest burst of shifts or did not change CLS
  consistently.
- With the mean instead of the Hodges–Lehmann estimate, 3 pages passed a 12% or 15% slowdown,
  because of one or two unusually slow loads.

Fresh December 14 controls on the previous tooling revision (S11) passed all 15 no-change pages
and confirmed 13 positive-control failures with no inconclusive pages. The two positive-control
passes measured +9.992% and +9.793%, below the limit; the old "11%" fixture is no longer uniformly
11% as live content and baselines change. Creative Cloud Pro confirmed +10.359% and +10.017%,
demonstrating detection close to the limit. These were reruns: their original workflow definition
does not validate the latest artifact rules.

### Hosted reliability controls (S12)

Nine fresh pull-request events on December 14 exercised the
[final reliability revision](https://github.com/robert-bogos/milo/commit/b33f50db47d61c5e070b93f45daa1f0dea979ec2)
on the test fork. Official reports were independently regraded from the native measurements:
61 page/scenario results, 87 measurement rounds, no inconclusive results, complete changed-file
coverage and 9–10 usable pairs per gated metric. Actual device/CPU settings and US document
geography were verified. Desktop and boundary experiments used isolated two-/three-page bases;
they did not change the default matrix.

| Control | Pages | Observed outcome |
| --- | --- | --- |
| [Mobile no-change](https://github.com/robert-bogos/milo/actions/runs/49255452692) | 15 | All pass; LCP estimates -0.40% to +0.75%. One unusually slow CPU pair discarded. |
| [Legacy nominal +9%](https://github.com/robert-bogos/milo/actions/runs/49255464255) | 15 | 12 measured +8.25% to +9.30% and pass. Three actually exceed 10% in both rounds and fail. This is no longer a pure negative control. |
| [Legacy nominal +11%](https://github.com/robert-bogos/milo/actions/runs/49255477151) | 15 | 12 confirmed LCP failures; three passes, including two whose initial over-limit estimate was not reproduced. |
| [Calibrated mobile +9.9%](https://github.com/robert-bogos/milo/actions/runs/49263059611) | 3 | Two pass; Business fails at +10.49%, then +10.10%. |
| [Calibrated mobile +10.1%](https://github.com/robert-bogos/milo/actions/runs/49263070066) | 3 | All pass: Acrobat +9.94%, Business +9.10%, CC Pro +10.68% then +9.88%. |
| [Calibrated mobile +10.5%](https://github.com/robert-bogos/milo/actions/runs/49263086402) | 3 | Acrobat and CC Pro confirm LCP failures; Business measures +9.9902% and passes. |
| [Physical 6 px shift](https://github.com/robert-bogos/milo/actions/runs/49259007832) | 3 | All confirm CLS increases of +0.0066 to +0.00695; LCP stays near zero. |
| [Desktop no-change](https://github.com/robert-bogos/milo/actions/runs/49256531410) | 2 | Both pass with the native desktop profile (1350x940, CPU1). |
| [Calibrated desktop +10.5%](https://github.com/robert-bogos/milo/actions/runs/49265578028) | 2 | Acrobat fails at +11.41%, then +10.59%; Business has no material LCP change and passes. |

Fixed-millisecond delays are calibrated stimuli, not ground-truth percentages: baselines and the
critical path vary, even between rounds. The near-limit results demonstrate both detection just
above 10% and non-confirmation when estimates cross the boundary. They do not prove that every
true +10.1% regression will be caught.

An offline practical-limit-test alternative was also evaluated on these measurements. Across the
nine calibrated mobile scenarios it produced one pass, one confirmed failure and seven
inconclusive results, versus six passes and three failures under the current policy. Enforcement
would therefore block eight instead of three scenarios. This is an uncertainty/blocking tradeoff,
not a validated error-rate improvement; no statistical-policy or sampling change was adopted.

Desktop complements mobile rather than replacing it, so both are measured. Acrobat's LCP was the
video on mobile and the H1 on desktop. Business's desktop LCP-node metadata was unavailable and
explicitly warned, rather than assuming an element.

The fresh Business failure artifact also verified the final retention rules: 20 Lighthouse HTML
reports, exactly four traces from pairs 1 and 2, and no raw `report.json`, devtoolslog, rejected,
warm-up or later-pair traces.

### Industry-method evaluation (December 14)

Research compared primary engineering/platform sources with the saved controls, rather than
assuming that a different product or fewer runs would improve detection.

| Method / source | Decision for this checker |
| --- | --- |
| [Sentry's per-PR output-size tracking](https://blog.sentry.io/javascript-sdk-package-reduced/) | Added deterministic changed-source byte deltas in the planning summary and final report, without more downloads or browser work. Milo serves ESM rather than Sentry's built SDK bundle, so these are explicitly source footprints, not transferred or executed bytes. No uncalibrated size gate was added. |
| [Shopify's lab/field loop](https://shopify.dev/docs/storefronts/themes/best-practices/performance/testing-for-performance), [Google's CWV definition](https://web.dev/articles/vitals) | Made missing INP/full-lifecycle coverage and absolute CLS explicit in the report. Field p75 remains separate from the PR delta gate. |
| [Mozilla's base/new CI comparisons and retriggers](https://source.firefox.dev/docs/testing/perfdocs/standard-workflow.html) | Retained paired raw measurements, robust estimates and independent confirmation. No evidence that replacing them with a simple average would improve this workload. |
| [Chromium Pinpoint adaptive testing and WebPageReplay](https://chromium.googlesource.com/chromium/src/tools/+/47bf385b0f1ba31f86061cd256c52d6f1d1a8d7c/perf/README.md) | Deferred. Proper adaptive inference is not repeated fixed-N p-value peeking; recording/replay also needs content-fidelity and maintenance validation. Neither is a drop-in five-minute fix. |
| [GitLab browser-score comparisons](https://docs.gitlab.com/ci/testing/browser_performance_testing/), [LHCI metric/resource budgets](https://googlechrome.github.io/lighthouse-ci/docs/configuration.html#assert) | Did not replace metric-specific checks with a mixed score or blindly enforce field limits as lab budgets. Calibrated per-page/resource budgets remain viable complements. |
| [LY's scenario-driven interaction auditing](https://developer.chrome.com/blog/perf-reporting-devtools-for-agents), [Vercel's field-attributed INP work](https://vercel.com/blog/demystifying-inp-new-tools-and-actionable-insights) | Confirmed the interaction coverage gap, but did not claim a production INP gate from a synthetic probe. Deterministic Adobe flows, source substitution and before/after reliability validation are still required. |
| [Vodafone's real-user A/B measurement](https://web.dev/case-studies/vodafone) | Supports the discussion's RUM-ring proposal as a complementary release layer. No production deployment, traffic split or telemetry/authentication change was made. |

Two offline probes used the nine saved S12 controls (61 scenarios), not new browser runs:

- A hard `lab LCP > 2500 ms or CLS > 0.1` budget would block all 15 unchanged mobile A/A pages.
  That is a counterfactual budget, not an LHCI default, and does not establish that their field
  CWV fails.
- A fixed first-seven-pair metric comparison changed one near-limit outcome (Acrobat plans in the
  legacy positive control, pass to fail). No confirmed ten-pair failures became passes. This
  does not validate adaptive sampling, error rates or source coverage for the shorter prefix;
  the ten-pair policy remains unchanged.

A separate exploratory Chrome experiment used four trusted post-load clicks, with synthetic
40/300/300/40 ms handlers. Click Event Timing was 56/320/328/64 ms while the recorded LCP candidates
stayed unchanged. This demonstrates that a post-load regression can escape navigation LCP, not
that these numbers measure Adobe's INP or validate a mandatory CI gate.

The source-size and report-scope enhancements do not change measurement code, sampling, gates
or thresholds. Their validation is local tests and saved-data replay; the nine hosted runs above
validate S12, not a fresh hosted execution of these later diagnostic enhancements.

## Limitations

- Lab data, not field data.
- Only text files (`.js`, `.css`, `.json`, `.html`, `.svg`, `.txt`) are swapped; changed images and
  fonts are listed but not measured. Deleted files are not removed from the page.
- Discovery does not scroll or click, so code that loads only on interaction is not detected.
- Source requests are not proof that the changed function executed. Use a demo that exercises the
  relevant variant or state; inspect its trace when attribution matters.
- Before-LCP request counts are informational. A slower LCP can move existing requests across the
  boundary without adding any resources; the diagnostics distinguish these paths from newly
  observed Milo paths. Overridden scripts can report zero encoded bytes despite nonempty parsed
  code, so these numbers are not used as transfer-size budgets.
- Mobile and desktop are Lighthouse lab presets, not real devices. Locale, consent and experiment
  states can select different LCP elements and code paths; results are not a claim of field-wide
  coverage.
- perf-tools measures at most 10 pairs per page and device.
- CLS is the page's largest burst of layout shifts. A new shift that lands outside that burst
  and is smaller than it leaves CLS unchanged, so it does not fail the check.
- Speed Index does not gate, so the workflow makes it optional in perf-tools, which otherwise
  rejects a load without one. On US runners, `acrobat.html` is covered by a near-white layer about
  20 seconds into the load, which makes its Speed Index 0. LCP and CLS are not affected.
- Lighthouse 13 can raise a protocol error from its CPU-idle wait after the page closed or
  navigated, outside the load it belongs to. The measure job ignores these errors, which would
  otherwise stop perf-tools and lose the page's finished pairs.

## Local use

```sh
cd .github/performance
npm ci --ignore-scripts
```

`node cli.js measure` needs a perf-tools checkout (`PERF_TOOLS_DIR`, with
`npm ci --omit=dev --ignore-scripts`), a sources directory from `node cli.js plan`
(`PERF_SOURCES_DIR`) and the page (`PERF_PAGE`, a matrix entry from the plan). Results are written
to `perf-output/`, or to `PERF_OUT_DIR`. Outside the US, pages may show a cookie banner, which
changes LCP.
