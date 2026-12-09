---
paths: ["libs/**"]
applyTo: "libs/**"
---

# Performance rules

Milo's budget before LCP is about 200 KB, and most pages already go over it. Files that
load one after another (a waterfall) are the most common performance problem in Milo;
unneeded bytes are the next.

## Static imports

- A file can't start running until all its static imports (and theirs) have
  downloaded. In a block that can be first on the page, each one delays LCP.
- Importing from `libs/utils/utils.js` costs nothing: it is always loaded before any
  block runs. A few others are usually loaded already too (for example
  `libs/martech/martech.js`). Most other static imports add a step to the waterfall.
- Before adding a static import to such a block:
  - A small helper used in only one other place: copy it into the block. A little
    duplication is cheaper than a waterfall step.
  - Only needed inside one `if`: use `await import()` inside that branch, so the other
    path doesn't wait for it.
  - Unavoidable, and the block is often the LCP block on real pages: add it to
    `STATIC_BLOCK_DEPS` in `libs/utils/utils.js` (or call `registerBlockDeps`). It is
    then preloaded in parallel with the block whenever the block is in the first
    section (`preloadLcpCodeFiles`). Ask the developer to confirm the block is often
    LCP before adding an entry; every entry adds to `utils.js`, which every page loads.

## Dynamic imports

- Don't chain them. `await import(a)`, then an `if`, then `await import(b)`, then
  another `if` and `await import(c)` is three downloads in a row. If they're likely to be
  needed, start them all at the top of `init()` and await each one where it's used
  (see `asideJsPromise` in `libs/blocks/global-navigation/global-navigation.js`):

  ```js
  const modalReady = import('../modal/modal.js');
  // … later, inside the branch that needs it:
  const { getModal } = await modalReady;
  ```
## Parallel loading
- Run independent awaits together (`Promise.all`), not one after another. If there are multiple promises being started, in a block
  try to gather as many as possible and await at the last possible moment before leaving the block code. Parallel loading is usually
  good for performance.

## Bytes

- Keep shipped files small. Code that runs rarely (an uncommon variant, an
  authoring-only feature) goes into its own file and is imported when needed, ideally in
  parallel with other work.
- Milo files are served as written, compressed but not minified, so comments ship to
  every visitor. Keep comments in `libs/` sparse: no comments that restate the code, no
  commented-out code, no JSDoc on simple internal functions. Comment only what the code
  can't say, such as a browser workaround or a non-obvious reason.

## Loading

- Read `.agents/knowledge/page-lifecycle.md`. Each section waits for all of its blocks,
  so anything awaited in an `init()` delays every section below it.
- Don't add requests before the first section has loaded. Milo's "post-LCP" phase
  (`loadPostLCP`) starts when the first section's blocks finish, not when the browser
  records LCP. Personalization (Target, XLG, AJO, MEP) deliberately loads before
  sections (`checkForPageMods`); don't add to that path without a measured reason.
  Third-party scripts go in `libs/scripts/delayed.js`.
- Defer work that isn't needed for the first paint: `createIntersectionObserver` from
  `libs/utils/utils.js`, the `milo:deferred` event, or an import when the user acts.
  Don't write your own observer helper.
- Making the LCP image eager is the consumer's job, not Milo's. Don't add
  `loading="lazy"` to images that can be in the first section.
