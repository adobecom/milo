# Milo — agent guide

Read this first, whatever tool you are. It is short on purpose. More detail is loaded
only when you touch matching files (see "Rules by path").

## What Milo is

Milo is the shared front-end library for adobe.com sites on AEM Edge Delivery. Code in
this repo runs on many consumer sites (da-cc, da-bacom, da-dc and others). A bug here
ships to all of them, and adobe.com outages cost revenue. Prefer a smaller, safer change
over a faster one.

## Map

| Path | What lives there                                                                                                                                                            |
|---|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `libs/blocks/` | C1 blocks (the original design system). Also shared infrastructure blocks: `fragment`, `section-metadata`, `merch*`, `language-selector`, `market-selector`, `region-nav`   |
| `libs/c2/blocks/` | C2 blocks (the site redesign - all new blocks)                                                                                                                              |
| `libs/c2/styles/` | `styles.css`: the C2 design tokens (`--s2a-*`) and styles shared by every C2 block. `s2a-tokens.css` is a generated copy of the tokens that pages don't load                |
| `libs/utils/` | `utils.js` (page bootstrap, block loading, `createTag`, `getConfig`, `getMetadata`), `decorate.js` (shared decoration helpers)                                              |
| `libs/features/` | Features loaded at fixed points in the page lifecycle (personalization/MEP, placeholders, …)                                                                                |
| `libs/martech/`, `libs/scripts/delayed.js` | Analytics and third-party loading                                                                                                                                           |
| `libs/deps/` | Vendored or generated third-party code. Avoid editing by hand                                                                                                               |
| `libs/mep/<test-id>/` | Frozen copies of blocks for running MEP experiments. Live for visitors in that experiment (manifest `useblockcode`). Don't touch unless the ticket is about that experiment |
| `libs/scripts/scripts.js` | Start-up script for milo.adobe.com only. Each consumer site has its own                                                                                                     |
| `tools/` | Internal tools and DA apps (`da.live/app/adobecom/milo/tools/<name>`)                                                                                                       |
| `test/` | Unit tests (Web Test Runner), mirrors `libs/`                                                                                                                               |
| `nala/` | End-to-end tests (Playwright)                                                                                                                                               |

**How a page picks C1 or C2:** page metadata `foundation: c2`. The loader then serves
blocks listed in `C2_BLOCKS` from `libs/c2/blocks/` and refuses C1-only blocks
(`getBlockData` in `libs/utils/utils.js`). Pages and experiments don't mix C1 and C2
blocks. The exceptions are built in: the C2 navigation/footer on C1 pages, and
auto-blocks on C2 pages.

**How a block name is resolved:** a name in `C1_BLOCKS` (on C1 pages) or `C2_BLOCKS`
(on C2 pages) loads from Milo; any other name loads from the consumer site's own
`blocks/` folder. So adding a name to those lists takes over any consumer block with the
same name. Details: `.agents/knowledge/page-lifecycle.md`.

## Core rules (ranked; if anything else conflicts, these win)

1. **Understand before you change.** Find the root cause. Read the whole file. Find every
   caller of what you change, including other `adobecom` repos for anything exported
   from `libs/utils/` or `libs/features/`.
2. **Don't break authored content.** Class names, block variant names, heading IDs,
   metadata keys and config keys are used by live pages. Renaming one is a migration,
   not a refactor.
3. **Keep the change small.** Only what the ticket needs. No drive-by refactors, no
   unrelated files (`package-lock.json`, `libs/deps/`, `libs/mep/`, tool output folders).
4. **Verify in a browser, not only in tests.** For anything visual or interactive:
   before and after on a real page, at mobile, tablet and desktop widths, in Chrome,
   Safari (WebKit) and Firefox. Check the console for errors, check for layout shift,
   click through the interactive parts the change touches (not the whole page), check the
   keyboard. Use the `review-change` skill (it also reviews the code first).
5. **Performance and accessibility are release criteria.** Don't add requests before the
   largest content paints (LCP) unless the LCP element needs them, and say so in the PR
   if you do. Request only what is needed, and load things in parallel rather than one after another if possible.
   Every byte ships to every visitor, so keep comments sparse. Meet WCAG AA.
6. **Say what you didn't do.** The PR description lists what you tested and how, what
   you didn't test, and any follow-ups. If a rule here contradicts the code you are
   reading, say so in the PR. Don't silently pick one.

## Commands

```sh
npm run libs                               # local Milo at http://localhost:6456 (needs AEM CLI). Also means you can tests consuming sites by adding ?milolibs=local
npm run lint                               # ESLint + Stylelint (Stylelint currently skips libs/c2, run it yourself)
npm run test:file -- test/blocks/x/x.test.js
npm test                                   # full suite; required for libs/utils changes
npm run nala local test=<file>.test.js     # end-to-end
```

Test a branch on a real site: `https://main--da-cc--adobecom.aem.live/<page>?milolibs=<branch>&martech=off`.
Prefer `.aem.live`: `.aem.page` usually needs sign-in (`.agents/knowledge/eds-and-da.md`).

## Rules by path

| You touch | Read |
|---|---|
| `libs/**` | `.agents/rules/performance.md` |
| `libs/c2/**` | `.agents/rules/c2.md` |
| `libs/c2/**/*.css` | also `.agents/rules/c2-css.md` |
| `libs/blocks/**` | `.agents/rules/c1-blocks.md` |
| `libs/blocks/**`, `libs/c2/**`, `libs/features/**` | also `.agents/rules/accessibility.md` |
| `libs/utils/**`, `libs/features/**`, `libs/martech/**`, `libs/scripts/**`, `libs/styles/**`, `libs/c2/styles/**` | `.agents/rules/shared-code.md` |
| `test/**` | `.agents/rules/tests.md` |
| page loading, performance, fragments, analytics, `libs/utils/utils.js` | `.agents/knowledge/page-lifecycle.md` |
| URLs, branches, content, sheets, caching, DA tools | `.agents/knowledge/eds-and-da.md` |
| anything | `.agents/known-traps.md` before you finish |

## Working on a ticket

1. Read the Jira ticket and its acceptance criteria. Unclear criteria: ask, don't guess.
2. Read the code you will change and every caller of it (core rule 1). Load the rules
   for those paths (table above).
3. Building a C2 block from a Figma design: use the `build-block-from-figma` skill.
   Otherwise copy patterns from the closest existing block of the same kind.
4. Write or update unit tests (`.agents/rules/tests.md`). Run them, ESLint, and Stylelint on
   changed CSS.
5. Check `.agents/known-traps.md`, then run the `review-change` skill on your own change and fix
   what it finds.
6. Open the PR (below), with the report from step 5 in the description.

## Pull requests

- Base branch: `stage`. Only target `main` when the ticket asks for a hotfix.
  (`CONTRIBUTING.md` still says `main`; that is out of date.)
- Branch name: lowercase letters, digits and single dashes, at most 47 characters
  (the `<branch>--milo--adobecom` preview hostname must stay within 63). Usually the Jira
  key plus a short slug.
- Use `.github/pull_request_template.md`: Jira link (`MWPW-…`), before/after test URLs.
  Read the ticket's acceptance criteria and check each one; reviewers do.
- Run the `review-change` skill on your own change before opening the PR, and when asked
  to review someone else's.
- How a PR ships (part automated, part team practice):
  - Team practice: 2 approvals (the merge bot's default) and no open change requests.
    PRs labelled `needs-verification` also need a QA engineer to verify them.
  - Then the PR author adds `Ready for Stage`, and a bot merges batches into `stage`.
  - The `[Release] Stage to Main` PR goes to production after sign-off (`SOT`) labels.
  - Merges pause during release freezes (RCP).
  - An agent never adds `Ready for Stage` itself; leave that to the human owner.
    `zero-impact` is applied automatically.
