# Known traps

Things that have caught people (and agents) in real Milo PRs. Each one is short. If you
hit a new one, add it here in the same PR.

| Trap | What to do instead | Seen in |
|---|---|---|
| `createTag(tag, attrs, 'some string')` parses the string as HTML. Authored text like `Comparing <models> & tools` gets mangled | Pass nodes, or set `textContent` | #7191, #7175 |
| A C2 unit test without `<meta name="foundation" content="c2">` loads the C1 block of the same name through `loadBlock` | Add the meta before loading (see `test/blocks/aside-c2/`) | #7191 |
| `libs/mep/<test-id>/` folders are frozen copies of blocks for running experiments | Leave them alone unless the ticket is about that experiment | #7148, #7149 |
| Existing C2 CSS has many raw `px` values, hex colors, `min-width` media queries and `left`/`right` | Don't copy them; follow `.agents/rules/c2.md` | `libs/c2/blocks/**` |
| Stylelint doesn't run in CI and `npm run lint:css` skips `libs/c2` and `libs/features` | Run `npx stylelint <your files>` yourself. Ignore `property-no-unknown` on newer properties (old Stylelint version) | `package.json`, `.github/workflows/run-lint.yaml` |
| ESLint in CI only runs on changed `.js` files; `.mjs` files are never linted | Run `node --check` on `.mjs` files | #7244 |
| Browser automation writes `.playwright-mcp/` logs into the repo, and it isn't gitignored | Never commit it | #7203, #7253 |
| `dataset` values are strings, so `'false'` is truthy | Compare explicitly: `el.dataset.x === 'true'` | earlier review rules (no PR in the sample) |
| Moving, reparenting or wrapping sections changes `daa-lh` analytics numbering and breaks MEP `section N` selectors | Keep sections as direct children of `main`, in place; restyle instead of moving | #7191, #7222 |
| Generating new heading IDs breaks existing deep links (`#2026-trends`) | Keep an existing ID; only generate one when none exists | #7191 |
| Renaming a block variant class leaves already-authored pages unstyled | Check authored content first; keep the old name as an alias or plan a migration | #7251 |
| `(min-resolution: …)` media queries don't detect browser zoom | Test zoom by viewport size (200% zoom ≈ half the width and height) | #7182 |
| A hero exactly as tall as the viewport may not count as the LCP element | Known workaround in `router-marquee` CSS; don't "clean it up" | #7185 |
| Safari with an empty cache can re-fetch modules that were already preloaded | Test performance changes in Safari with the cache disabled | #7151 |
| Older Firefox versions lack features behind `@supports`; fallbacks broke clicking | Test the fallback path in an older Firefox | #7148 |
| Some fixes need a change in another repo (MAS for checkout URLs, CaaS for collections) | Open the companion PR, link both, hold the merge until both are tested | #7179, #7210 |
| Adding a name to `C1_BLOCKS` (C1 pages) or `C2_BLOCKS` (C2 pages) makes consumers load Milo's block instead of their own block with that name | Search consumer repos for the name first | `getBlockData` in `libs/utils/utils.js`; [Slack thread](https://adobe.enterprise.slack.com/archives/C03HAU5SU2E/p1693510063648599) |
| Hand-added `--s2a-*` values in `libs/c2/styles/styles.css` get dropped or conflict when the nightly S2A sync rebuilds the managed token rules | Use a block-prefixed custom property | `.github/workflows/update-s2a-styles.js`; #7191 |
| A media query nested inside a class that JS toggles didn't re-apply in WebKit in #7191 | Put the media query at the top level, the class inside it | #7191 |
| Milo core doesn't make the LCP image eager; consumer scripts do. A block that sets `loading="lazy"` on a first-section image delays LCP | Leave loading attributes alone in blocks that can be first | `libs/scripts/scripts.js`, `da-cc` scripts |
| A slow `await` in a block's `init()` holds back every section below it | Defer optional work (`milo:deferred`, observers, on-demand imports) | `processSection` in `libs/utils/utils.js` |
| Unit tests run only in Chromium | Safari/Firefox bugs need a browser check (`review-change`) | `web-test-runner.config.mjs` |
| `?milolibs=` only works on preview, stage and local hosts, and only for branch names made of letters, digits, `_` and `-` | Name branches `mwpw-123456-short-slug`; test on `.aem.page`, `.aem.live` or `stage` hosts | consumer `setLibs` (e.g. `da-cc`) |
| Live pages are cached in the browser for 2 hours | Check fresh publishes on `.aem.page` or with a cache-busting query | aem.live network profile |
| Sheets return 1,000 rows unless you pass `?limit=` | Pass a limit when the sheet can grow | aem.live spreadsheets doc |
| A C2 block missing from `C2_BLOCKS` loads from the consumer's own `/blocks/` folder instead (a 404, unless the consumer has a block of that name); a C1-only name on a C2 page isn't loaded at all | Add the name to `C2_BLOCKS`; check the page has `foundation: c2` metadata | `getBlockData` in `libs/utils/utils.js` |
| Testing a branch: the browser keeps serving an old `utils.js` (without your new `C2_BLOCKS` entry), so the block loads once and fails on reload | Disable the cache in the browser or test tool | `build-block-from-figma` skill, remote-branch workflow |
| `var(--s2a-…)` with a token name that doesn't exist fails silently. The Figma skill's `design-tokens.md` lists `--s2a-bg-*` and `--s2a-text-*`, which don't exist | Look the name up in `libs/c2/styles/styles.css`; colors are `--s2a-color-background-*`, `--s2a-color-content-*`, … | `libs/c2/styles/styles.css` |
| `<em><strong><a>` renders as an *outline* button, not a filled one (the Figma skill's `eds-patterns.md` says filled) | `<strong><a>` = filled, `<em><a>` and `<em><strong><a>` = outline | `getButtonType` in `libs/utils/decorate.js` |
| Typography and section-spacing tokens switch at 1024 px, not at the 768 px layout breakpoint | Check 768–1023 px separately | `tokens.responsive.md` block in `libs/c2/styles/styles.css` |
| Listeners or observers added inside the `decorateViewportContent` callback run once per viewport and keep removed nodes alive | Attach behaviour once to the block root | `viewport-content.md`, `decorate.js` |
| A hard-coded `font-family` (or `--s2a-font-family-*`) breaks Arabic, CJK and Thai pages, which swap `--body-font-family` / `--heading-font-family` | Use only those two variables | `:lang()` rules in `libs/c2/styles/styles.css` |
| Older docs mention `MILO_BLOCKS` and PRs against `main` (wiki tutorial, `CONTRIBUTING.md`) | The lists are `C1_BLOCKS` / `C2_BLOCKS`; PRs target `stage` | `libs/utils/utils.js`; merge workflows |
| `libs/deps/three.js` (and other `libs/deps/` files) are generated by `npm run build:*` or vendored. Hand edits are lost on the next build | Fix the source or the build script, or patch around it in Milo code | #7183 |
