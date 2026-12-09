---
paths: ["libs/blocks/**"]
applyTo: "libs/blocks/**"
---

# C1 block rules

C1 blocks run on most adobe.com pages today.

- **C2 imports some C1 code.** Changing `global-navigation/utilities/`, `merch`,
  `merch-card-autoblock`, `fragment`, `section-metadata`, `language-selector`,
  `market-selector`, `region-nav`, `iframe` or `modal-metadata` also changes C2 pages.
  Test both.
- **Blocks that exist in both C1 and C2** (for example `blog-header`, `global-navigation`,
  `tabs`): when you fix a bug in one, check whether the other has it too, and say so in
  the PR.
- **Other repos own part of the behaviour.** Commerce checkout URLs and merch cards are
  built in `adobecom/mas`. Collections run on `adobecom/caas`. If the fix needs a change
  there, check with the user first, and then if they approve open the companion jira ticket and link both.
- `export default function init(el)`; the loader loads the block's CSS.
- Use `createTag` for DOM and placeholders (`replaceKey`) or (`replaceKeyArray`) for user-facing text or texts.
- C1 CSS uses the variables in `libs/styles/styles.css` (`--color-*`, `--type-*`), not
  C2's `--s2a-*` tokens.
- Use logical CSS properties in new code. Older C1 files use `margin-left` and the like;
  don't copy them.
- Don't add CSS `@import` (it blocks rendering); about 10 older block CSS files still
  have one.
- **New blocks:** only shared, design-system blocks go into Milo. Site-specific blocks
  live in the consumer repo with a project prefix. Before adding a name to `C1_BLOCKS`,
  search the consumer repos (`gh search code "blocks/<name>" --owner adobecom`): on C1
  pages, every consumer will load Milo's block instead of its own block of that name.
