# How a Milo page loads

Read this before changing loading, performance, fragments, analytics, or anything in
`libs/utils/utils.js`. Function names are given instead of line numbers so this stays
true longer. The file is about 3,500 lines.

## 1. The consumer site starts it

Milo is not a site on its own. Each consumer site (for example `da-cc`, `da-bacom`) has
its own `scripts.js` / `utils.js` that:

1. Picks where Milo code comes from (`setLibs`): production uses `/libs`. On preview,
   stage and local hosts, `?milolibs=<branch>` loads `https://<branch>--milo--adobecom.aem.live/libs`,
   `?milolibs=local` loads `http://localhost:6456/libs`, and
   `?milolibs=<branch>--<repo>--<owner>` loads a fork (any value with `--` is used as the
   whole hostname prefix, so use the fork's own repo name). Values may only contain letters, digits, `_` and `-`.
2. Calls `setConfig` with its locales, `codeRoot`, `miloLibs` and site options.
3. Marks its own LCP image `loading="eager"` + `fetchpriority="high"`. **Milo core does not
   do this**; it is the consumer's job (see `eagerLoad` in `da-cc`'s
   `creativecloud/scripts/utils.js`, or `libs/scripts/scripts.js` for milo.adobe.com).
4. Calls `loadArea()`.

## 2. `loadArea(document)`

In order:

1. **Page changes first.** `checkForPageMods` loads MEP manifests and Target offers before
   any section renders, unless Target is set to apply after LCP (`targetEnabled:
   'postlcp'`, then `loadPostLCP` applies it). `?mep=off` skips it; `?martech=off` turns
   off Target, XLG and AJO. On C2 pages font loading starts even earlier, before this step.
2. **Document extras.** `decorateDocumentExtras`: page metadata, the header placeholder
   and the language banner.
3. **Sections, one at a time.** For each `main > div`:
   - `decorateSection` finds blocks and links.
   - `resolveHighPriorityFragments` first loads MEP lingo (country specific) section/block swaps and
     `#_inline` fragments, which are inserted into the section, then re-scans it.
     Ordinary `/fragments/` links are loaded later by the `fragment` block like any other
     block.
   - `processSection` loads placeholders, icons and every block in the section, and
     **waits for all of them** before the next section starts. A slow `init()` delays
     everything below it.
4. **LCP section.** The first section that has blocks - After it:
   `loadPostLCP` loads the global navigation, martech/Target (if not already loaded), georouting or the language
   banner, fonts and templates. On C2 pages it also loads Lenis smooth scrolling (on fast devices) and the
   scroll-animation fallback.
5. **After all sections.** `documentPostSectionLoading`:
   - the footer, the accessibility script, SEO features and Sidekick
   - `libs/scripts/delayed.js`, which starts a **3-second timer** for privacy, chat,
     Google sign-in and RUM sampling
   - section analytics: `daa-lh` on each `main > div`, in page order
   - the `#page-load-ok-milo` marker
6. **Deferred.** `loadDeferred` dispatches the `milo:deferred` event on the area, then
   loads optional features (links, Japanese line breaks, page-perf logging).

Ordinary fragments (the `fragment` block) run `loadArea` on their own content
(`libs/blocks/fragment/fragment.js`), without the document-only steps. `#_inline`
fragments are inserted into the parent section and decorated with it.

## 3. Loading one block

`loadBlock` → `getBlockData` decides where the code comes from, in this order:

1. **Refuse.** On a C2 page, a name that's only in `C1_BLOCKS` is not loaded (marked
   failed), unless it's an auto-block or page-agnostic (`preflight`, `merch-offers`).
2. **Default:** the consumer's own `<codeRoot>/blocks/<name>/`, or the base of an
   `externalLibs` entry that lists the name.
3. **Milo C1:** a name in `C1_BLOCKS` loads from `<miloLibs>/blocks/` on C1 pages (and
   for auto-blocks / page-agnostic blocks on C2 pages).
4. **Milo C2:** a name in `C2_BLOCKS` loads from `<miloLibs>/c2/blocks/` on C2 pages, and
   on C1 pages for the C2 global navigation, C2 footer (`gnav-foundation` /
   `footer-foundation: c2`) and `email-collection-c2`.
5. **MEP override:** an MEP manifest with `useblockcode` replaces the path (often
   `libs/mep/<test-id>/…`).

Steps 3 and 4 win over step 2. So a name in `C1_BLOCKS` replaces a consumer block of the
same name on C1 pages, and a name in `C2_BLOCKS` does the same on C2 pages.

The CSS and JS load in parallel, then `init(block)` is awaited, but all blocks in the section are awaited in parallel. 
Section Content is only displayed once all blocks in the section have finished loading to avoid CLS shifting. 
Block errors are caught and only written to the console (they don't reach Lana); outside production a fallback
error box is shown. The block is left half-built.

## What this means when you write code

- **Keep `init()` fast.** Don't await anything the first paint doesn't need. Start
  optional work after the `milo:deferred` event, with `createIntersectionObserver`, or
  with a dynamic `import()` when the user acts.
- **Don't move or wrap sections.** Analytics (`daa-lh`) and MEP `section N` selectors
  count `main > div` (#7191).
- **Never lazy-load an image that can be the LCP element.** Leave loading attributes to
  the consumer.
- **A name in `C1_BLOCKS` / `C2_BLOCKS` wins over consumer blocks.** Adding one makes
  consumers load Milo's block instead of their own block with the same name (on C1 or
  C2 pages respectively).
- **Third-party scripts** belong after LCP; the delayed phase starts 3 seconds after all
  sections have loaded, not 3 seconds after LCP.
