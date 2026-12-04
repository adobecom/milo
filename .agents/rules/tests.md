---
paths: ["test/**"]
applyTo: "test/**"
---

# Test rules

Web Test Runner with Chai `expect` (`@esm-bundle/chai`) and Sinon. Unit tests run in
**Chromium only** (`web-test-runner.config.mjs`), so they can't catch Safari or Firefox
bugs; that's what `review-change` is for. State leaks between tests because they share
one browser page.

## Where

- Put tests next to the block's existing tests. Most C2 blocks use
  `test/blocks/<name>/`; a few use `test/c2/blocks/<name>/`. *(Open: pick one.)*
- Fixtures go in `mocks/` next to the test and are loaded with
  `readFile({ path: './mocks/body.html' })`.

## How

- Load the module under test with `await import()` after the fixture is in the DOM
  (most tests do; module-level code then sees the fixture). Some older tests import
  statically; follow the file you're editing.
- `setConfig({ locales, miloLibs: 'http://localhost:2000/libs' })` before running code
  that reads config. Stub network calls with `sinon.stub(window, 'fetch')`.
- **C2 blocks:** if the test goes through `loadBlock` / `loadArea`, add
  `<meta name="foundation" content="c2">` first (see `test/blocks/aside-c2/`).
  Without it the page counts as C1, and a C2 block that shares a C1 name loads the C1
  version instead.
- Clean up in `afterEach` (`sinon.restore()`, viewport, scroll position, globals), not
  at the end of a test. A failed assertion skips the cleanup and breaks later tests.
- No fixed `setTimeout` waits for ordering. Use promises you resolve yourself, or the
  helpers in `test/helpers/waitfor.js` (`waitFor(predicate)`, `waitForElement`,
  `waitForUpdate`, `waitForRemoval`, `delay`). For screen sizes use `setViewport` from
  `@web/test-runner-commands`.
- Run one file with `npm run test:file -- <path>`. Patch coverage matters
  (Codecov reports on the PR).

## What

- Reproduce the bug, then show it's gone. A test that only checks your fix's internals
  stays green when the bug comes back another way.
- Cover authored-content edge cases: text containing `<` `>` `&`, missing optional
  fields, existing IDs, every variant the ticket mentions.
- For URL checks use `new URL(x).hostname`, not substring matching (code scanning flags it).
