---
paths: ["libs/utils/**", "libs/features/**", "libs/martech/**", "libs/scripts/**", "libs/styles/**", "libs/c2/styles/**"]
applyTo: "libs/utils/**,libs/features/**,libs/martech/**,libs/scripts/**,libs/styles/**,libs/c2/styles/**"
---

# Shared code rules

Everything here is used by many blocks and many consumer sites.

## Before you change anything

- List every caller in this repo. For anything exported, also search the `adobecom` org
  (`gh search code "<name>" --owner adobecom`). Consumer sites call Milo helpers directly.
- Don't rename, remove or change the signature of an exported function unless every
  caller is updated. Adding a new export is safe.
- Put the list of affected callers in the PR. Example: tightening `sanitizeHtml` also
  changed Marketo forms.

## Keep consumers working

- Changes to how existing content or config behaves are opt-in: gate them with page
  metadata or site config, so sites that haven't updated keep working. A new block or
  variant is opt-in already, because authors have to use it.
- Prefer per-page or per-site control (metadata) over a global switch, especially for
  sampling rates, logging volume and experiments.
- If consumers must change something, say so in the PR and plan the rollout (ship the
  new path first, remove the old one later).

## Performance

`.agents/rules/performance.md` applies here too. Specific to shared code:

- Anything awaited in a feature on the critical path delays the whole page.
- `libs/utils/utils.js` has no static imports. Keep it that way: use `await import()`
  inside the function that needs the module, and run independent awaits in parallel.
- Sheets return 1,000 rows by default; pass `?limit=` when you need more.

## Where features hook in

Features run at fixed points: `decorateDocumentExtras` (before sections),
`loadPostLCP`, `documentPostSectionLoading`, `loadDeferred`, or `libs/scripts/delayed.js`.
Put new work at the latest point that still works. Feature CSS paths are mostly built
from `config.base` (12 features) or `miloLibs || codeRoot` (3); follow the feature
you're editing.

## Logging

- Use `window.lana?.log(message, { tags, severity })`. Uncaught errors and unhandled
  promise rejections are sent to Lana automatically (`libs/utils/lana.js`), so a noisy
  error on a common page is a production problem.

## Testing

- Changes to `libs/utils/` need the full `npm test`, not just one file.
- A change to `libs/c2/styles/styles.css` (C2) or `libs/styles/styles.css` (C1, and
  loaded by consumer sites) needs a visual check of every block that uses the changed
  selectors or variables.
