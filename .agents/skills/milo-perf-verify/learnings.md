# milo-perf-verify learnings

Read this before a run; add to it after one that taught something. Newest first. Each entry:

```
## YYYY-MM-DD: short title
- Seen on: the PR or page, and the run (report path, or the numbers that showed it)
- Symptom: what the report or the run did
- Cause: why
- Status: fixed in <commit> | open | practice (no code change; follow the "Do")
- Do: what the next run should do
```

Don't delete a fixed entry: reports made before the fix still carry the symptom, and `--rerender` of an
old `runs.json` doesn't re-normalize URLs.

## 2026-12-04: an LCP image requested twice was read as "a bigger image"

- Seen on: adobecom/milo#7281 (section-metadata `images` → `decoratePictures`), a local test page with a
  marquee; mobile LCP +324 ms, tablet +104 ms.
- Symptom: the report listed `?width=1000&format=webply` as a "new request before LCP", called nothing
  else out, and suggested a preconnect to the page's own host. The PR comment blamed the larger file.
- Cause: Milo's `loadLCPImage` requested the authored source as the page loaded; section-metadata then
  prepended new `<source>`s, and the browser aborted that fetch (or finished it unused) and started the new
  URL ~470 ms later on mobile. The restart was most of the LCP cost and the bigger file only ~17 ms. The
  old URL still appeared on the after side, so the rename matcher couldn't pair it. The "LCP waits on X"
  rule needs a JS stack, and a source swap has none (initiator `other`). The preconnect rule didn't check
  whether the base already used the host.
- Status: fixed: report.mjs detects "requested twice" per load, splits LCP into request start, download and
  paint (Where the LCP time went), and suggests a preconnect only for hosts the base never contacted.
- Do: when LCP moves, read Where the LCP time went before naming a cause. A later start is a
  scheduling problem; only a longer download is about bytes. If the base's image arrived before first
  paint (LCP = FCP), a later arrival costs LCP only what passes that paint: 475 ms later arrival, +324 ms
  LCP. Compare the second URL's rendition with the PR's intent (here a "larger" option chose a smaller
  width on tablet and desktop).

## 2026-12-04: `--no-changed` was rejected as if it weren't passed

- Seen on: the Forge C2 blog first-section runs (same Milo on both sides, only the document changed).
- Symptom: `perf.mjs --no-changed …` still stopped with "say which code is under test".
- Cause: the arg parser maps `--no-x` to `x: false`, but the check read `a['no-changed']`.
- Status: fixed in 8f4a66fe8 (`a.changed !== false`).
- Do: for a content-only comparison (same Milo code, different documents) pass `--no-changed`, or
  better, `--expect-request` with the block's JS so the run still proves the block loaded.

## 2026-12-04: a false TRADE-OFF from the page's own document in local mode

- Seen on: project-plan C2 blog page, `x-before.html` vs `x-after.html` served from two worktrees.
- Symptom: the verdict said TRADE-OFF: "new before LCP: {site}/tmp/perf/x-after.html", "no longer before
  LCP: {site}/tmp/perf/x-before.html". Inline-script stacks pointed at the two names too.
- Cause: in local mode the Milo origin is the page origin, and the page key kept the file name, so one
  document read as one new and one removed request.
- Status: fixed in 8f4a66fe8: `makeNormalizer` keys the measured page itself as `{page}`.
- Do: on reports made before the fix, ignore a request pair that is just the two page files. Prefer the
  same file name on both sides (each worktree serves its own `tmp/perf/x.html`) where the pages differ
  only by the code under test.

## 2026-12-04: `--allow-unexercised /libs/…` never matched

- Symptom: the run stopped with "no scenario requests /libs/c2/blocks/forge-tag-cta/…, pass
  --allow-unexercised", and passing that exact path changed nothing.
- Cause: changed files are repo-relative (`libs/…`); the excuse was matched with `includes`, and the
  error printed the path with a leading `/`.
- Status: fixed in 8f4a66fe8: leading slashes are stripped, and the error prints a pasteable value.
- Do: a folder excuses everything under it: `--allow-unexercised libs/c2/blocks/forge-tag-cta/`.

## 2026-12-04: the changed-code check fired only after a full viewport

- Symptom: a `--changed` range that included unrelated blocks (card, tag-cta, quote) measured all of
  mobile (~10 min under load) and then stopped as not measurable.
- Cause: the "together the scenarios missed a changed file" check ran after the first viewport's
  measured runs.
- Status: fixed in 8f4a66fe8: every scenario warms up first, then both checks run, then the measured loads.
- Do: when `--changed` spans a branch with unrelated work, either narrow the range to the commits under
  test or excuse the unrelated block folders up front.

## 2026-12-04: "one block in the first section" is a preflight rule, not a perf lever

- Seen on: Forge C2 blog drafts (blog-header + section-metadata in section 1).
- Symptom: expectation that removing the extra block would speed up LCP.
- Finding: removing a section-metadata row from section 1 was within jitter on all viewports (same Milo,
  document only). It loads in parallel and later sections need it anyway. The real win came from moving
  imports off the LCP section (milo `bacom-blog-c2` 62fa969f5..9bd3b5472: header, side nav and related
  content in one group; CaaS imported only when related content loads): mobile LCP 4136 → 2716 ms,
  tablet 1356 → 644 ms, requests before LCP 58 → 44 / 83 → 47.
- Status: practice.
- Do: attribute code vs content as separate runs: new code + old document vs new code + new document
  (content effect), and old code vs new code on one document (code effect). Don't credit a content change
  with a code win measured in the same run.

## 2026-12-04: drafts and DA media answer 401 to the harness

- Symptom: `.aem.page` drafts and `content.da.live` images 401 without a login cookie.
- Status: practice.
- Do: rebuild the page from its source document with milo-local-testpage `--from`, swap media for the
  published URLs from the `.aem.live` `.plain.html` (decode `&#x26;` to `&`), turn the metadata block into
  `<meta>` tags, and pass `--meta header=off,footer=off,footer-promo-tag=-` unless the chrome is under test.
  Serve the source pages from a throwaway `python3 -m http.server` (we used 6480), and each side from its
  own worktree (6471, 6472).

## 2026-12-04: host load

- Seen on: a 16-core laptop at load 23–29 during the runs.
- Finding: medians stayed tight (mobile LCP min–max 30–80 ms per side), so the deltas held, but a 3-viewport,
  5-run comparison took 25–30 min.
- Do: still disclose the load the report records; rerun a borderline verdict when the host is quiet.
