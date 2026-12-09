# Edge Delivery (aem.live) and DA facts that matter in Milo

Sources are the public aem.live documentation, checked on 2026-12-03. Read this when you
work on URLs, content, fragments, indexes, sheets, caching or DA tools.

## Content and URLs

- **Preview vs live.** `*.aem.page` serves previewed content; `*.aem.live` serves
  published content. Code comes from the branch in the hostname:
  `https://<branch>--<repo>--<owner>.aem.page/`.
  ([anatomy](https://www.aem.live/developer/anatomy-of-a-project))
- **Test on `.aem.live`.** Most consumer sites' `.aem.page` answers 401 without sign-in,
  and `main--milo--adobecom.aem.page` has little real content. Use `.aem.page` only for
  content that isn't published yet (see below).
- **Branch names.**
  - The whole `<branch>--milo--adobecom` part must be 63 characters or less, so a Milo
    branch name can be at most 47 characters.
  - Use lowercase letters, digits and single dashes. No `--`, no `/`; consumer
    `?milolibs=` handling also rejects dots.
  - ([limits](https://www.aem.live/docs/limits))
- **Authored blocks are tables.** The first row is the block name, plus options in
  brackets that become classes. We call them variants. Block class names are letters, digits and single dashes,
  can't start with a digit, and have no underscores. Blocks can't be nested.
  ([markup](https://www.aem.live/developer/markup-sections-blocks))
- **Metadata.** A page's own `Metadata` block wins over bulk metadata sheets. Milo reads
  it with `getMetadata(name)`. ([metadata](https://www.aem.live/docs/metadata))

## Testing a protected `.aem.page`

In a browser, people sign in with Sidekick. Sidekick doesn't set a cookie; it adds an
`authorization: token <site token>` header to `*--<repo>--<owner>.aem.page` requests
([site authentication](https://www.aem.live/docs/authentication-setup-site),
`adobe/aem-sidekick` `src/extension/auth.js`). Test browsers might not have Sidekick, so use
the AEM CLI as a signed-in proxy. This will give you a read only token:

1. In an empty folder: `git init`, an empty commit on `main`, and
   `git remote add origin https://github.com/<owner>/<repo>.git` (the CLI needs all three).
2. `aem up --url https://main--<repo>--<owner>.aem.page --port <port> --no-open`.
3. A person opens `http://localhost:<port>/.aem/cli/login` in Chrome or Firefox (not
   Safari) and signs in. The CLI keeps the token in `.hlx/` and gitignores it; never
   read or print it.
4. Test on `http://localhost:<port>/<page>?milolibs=<branch>`, in any browser.

The preview answers 403 to proxied code requests that carry a browser `Origin` header,
so the consumer's own scripts fail to load. In Playwright, refetch them without it:

```js
await page.route(`http://localhost:${port}/**`, async (route) => {
  const headers = { ...route.request().headers() };
  delete headers.origin;
  route.fulfill({ response: await route.fetch({ headers }) });
});
```

Calls that check the page's origin (pricing, sign-in) still fail on `localhost`; don't
report those as bugs. For other calls that fail, be sure to always check out stage and 
ensure if they don't fail there to be certain the bug is not a false positive.  

## Fragments

- A fragment is a separately authored document, fetched as `<path>.plain.html` and
  inlined by Milo's `fragment` block.
- Fragment content isn't in the page's initial HTML or the server-side index, and
  crawlers that don't run JavaScript may not see it. Keep the page's main content in the
  page itself; fragments are for reuse. Good practice is for the LCP content to not be from a fragment
  ([fragments](https://www.aem.live/docs/fragments))

## Sheets, indexes, placeholders

- **Sheets** (spreadsheets as JSON) return **1,000 rows by default**. Add `?limit=<n>`
  if you need more (Milo's query-index fetch uses `?limit=30000`).
  ([spreadsheets](https://www.aem.live/developer/spreadsheets))
- **Query indexes** are built from the server HTML, not the page after Milo decorates
  it. ([indexing](https://www.aem.live/developer/indexing))
- **Placeholders** are a `placeholders` sheet with `Key` / `Value` columns per locale
  (Milo reads `item.key` / `item.value` from `<contentRoot>/placeholders.json`, see
  `libs/features/placeholders.js`). The aem.live docs use `Key` / `Text`; Milo's sheets
  don't.

## Performance guidance from aem.live

- Before LCP: under about 200 KB, and no second origin. Later: lazy first-party content,
  then third-party code at least 3 seconds after LCP.
  ([keeping it 100](https://www.aem.live/developer/keeping-it-100))
- Milo differs from the aem.live boilerplate, so measure real consumer pages instead of
  assuming the boilerplate's numbers.
- Field data (RUM / Operational Telemetry) samples 1 in 100 page views by default.
  ([operational telemetry](https://www.aem.live/docs/operational-telemetry))

## Working practices (aem.live)

- Discuss AI-generated changes with a big blast radius with the maintainers first. 
- Every PR has test URLs on the branch that show the change, passes lint and keeps
  Lighthouse green on mobile and desktop.
- Changes stay backwards-compatible with content that is already authored.
- ([dev collaboration](https://www.aem.live/docs/dev-collab-and-good-practices))

## DA (Document Authoring, now "Experience Workspace")

- Most Milo consumer sites are authored in DA (`da.live`). Some content is still
  SharePoint/Word, mostly excels (json)
- **Preview** updates `aem.page`. **Publish** updates both preview and live. Versions
  are created on preview, publish, translation/rollout and snapshots, or by hand; ordinary edits are not versions. Make a
  version before any destructive change.
  ([versions](https://www.aem.live/docs/ew/authoring/version-history))
- **DA apps** are pages in a repo's `tools/` folder, opened as
  `https://da.live/app/<org>/<repo>/tools/<name>`. Add `?ref=<branch>` to test a branch.
  Milo's are `tools/floodgate.html` and `tools/graybox.html`; #7198 (open) adds
  `tools/project-tracking.html`.
  ([apps and plugins](https://www.aem.live/docs/ew/developing/apps-plugins))
- Test content goes under the site's `drafts/<ldap>/` folder, never into production paths.
  Preview it; don't publish it. Steps: the `milo-local-testpage` skill.
- **Admin API gotchas** (checked 2026-12-07): `POST admin.da.live/copy/<org>/<repo>/<path>`
  needs `destination=/<org>/<repo>/<path>` (the docs show it without org/repo; that's a
  400), allows another repo in the same org, and silently overwrites. A live page may
  have no DA source left, so `GET admin.da.live/source/…` before copying.
