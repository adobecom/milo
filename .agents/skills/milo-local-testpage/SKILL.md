---
name: milo-local-testpage
description: >
  Launch Milo locally (one `aem up` per checkout, side by side) and get a page that actually
  exercises a changed block: find an existing test page, point a consumer page at local Milo
  with ?milolibs=local, or create a test page in DA under /drafts/<ldap>/ (in milo or a consumer
  project) by copying a real page or uploading a block snippet. Use for "run milo
  locally", "serve both branches side by side", "make a test page for this block", "the test
  URL doesn't load the block", or as the page step of milo-perf-verify. Often enough you'll find 
  good pages to test in the Jira description. 
---

# Launch Milo locally and author a test page

A check is only as good as its page. This skill gets you a running Milo and a page that loads
the code a PR changed, on one checkout or on two side by side (base and PR).

## 1. Run Milo

`npm run libs` is `aem up --port=6456`, and serves the checkout's `libs/` at `http://localhost:6456/libs`.
Every consumer site's head script maps `?milolibs=local` to exactly that address, on `.aem.`,
`.hlx.`, `.stage.` and `local` hosts.

**One checkout per side, never `git checkout` in the shared one.** Other sessions use it:

```sh
git remote get-url origin        # must be adobecom/milo; use that remote's name below if yours differs
git fetch origin <base> <pr-branch>
git worktree add --detach ../milo-before origin/<base>
git worktree add --detach ../milo-after  origin/<pr-branch>
ln -s ../milo/node_modules ../milo-before/node_modules   # aem/playwright come from milo's install
ln -s ../milo/node_modules ../milo-after/node_modules
(cd ../milo-before && npx aem up --port=6471 --no-open --livereload=false)   # run in the background
(cd ../milo-after  && npx aem up --port=6472 --no-open --livereload=false)
```

- Run each `aem up` as a background (async) command and keep its handle. Check it answers before
  using it: `curl -s -o /dev/null -w '%{http_code}' http://localhost:6472/libs/utils/utils.js` → 200.
- `--livereload=false` keeps the livereload script out of the page, which would otherwise be a
  request and a websocket that are on one side only if the flags differ.
- For a PR from a fork, fetch it with `git fetch origin pull/<N>/head:pr-<N>`.
- Stop the servers and `git worktree remove` the checkouts when you're done.

## 2. Find a page that loads the change

Confirm, don't assume. Open the page and check that the block's files are requested
(`/libs/blocks/<block>/` or `/libs/c2/blocks/<block>/`), and that the block element ends with
`data-block-status="loaded"`.

| Source | Where |
|---|---|
| The PR body's test URLs | Swap `.aem.page` for `.aem.live`: `.page` answers 401 without sign-in (for unpublished pages, see "Testing a protected `.aem.page`" in `.agents/knowledge/eds-and-da.md`). |
| Nala specs | `nala/blocks/<block>/<block>.spec.js`: the `path` entries are test pages. |
| Milo docs | `https://main--milo--adobecom.aem.live/docs/library/blocks/<block>` |
| Consumer pages | `?milolibs=local` (local Milo on :6456), or `?milolibs=<branch>` / `branch--milo--<owner>` for pushed code. |

Common reasons a page doesn't exercise the change:

- **C2 names.** On a page with `<meta name="foundation" content="c2">`, Milo loads a block from
  `libs/c2/blocks/` only if its name is in `C2_BLOCKS` (`libs/utils/utils.js`). A C1-only name is
  refused: the block gets `data-failed="true"` and an "is a C1 block" message. Any other name loads
  from the consumer's own code, which a local Milo doesn't serve. So author `aside-c2`, not `aside`.
- The block is in a later section, and the page needs a scroll before it decorates.
- A feature flag or metadata turns it off (`<meta name="...">`, see the block's `getMetadata` calls).

## 3. Create a test page in DA under `/drafts/<ldap>/`

Test pages live in DA, never in production paths and never in local files. Reviewers can open them,
and the same page runs the before and after Milo (step 6).

Every call below needs a DA token. Pass it through a header file so it never appears in a command line
(which other processes can read):

```sh
da_auth() { printf 'Authorization: Bearer %s\n' "$(da-auth-helper token)"; }
curl -H @<(da_auth) …
```

Login: `da-auth-helper login`, Skyline profile. A 403 on every path usually means a stale token; log in
again. Never print the token.

1. **Where.** Take the LDAP from `git config user.email` (the part before `@`) and confirm it with the
   user. Ask which project the page belongs in: `milo`, or the consumer project to test on (`da-cc`,
   `da-bacom`, …). Path: `/drafts/<ldap>/<name>.html`, for example `/drafts/vhargrave/testpage-tabs.html`.
2. **Check before writing.** Copying silently overwrites.
   - Source exists: `curl -H @<(da_auth) https://admin.da.live/source/<org>/<repo>/<path>.html`
     → 200. A live page can have no DA source left (da-cc `/creativecloud/plans` in Dec 2026); pick another.
   - Destination is free: the same call on the destination → 404. Otherwise pick another name or ask.
3. **Copy a real page** (preferred: real content, real length):

   ```sh
   curl -X POST -H @<(da_auth) \
     --form "destination=/<org>/<repo>/drafts/<ldap>/<name>.html" \
     "https://admin.da.live/copy/<org>/<repo>/<source-path>.html"   # → 204
   ```

   The destination starts with `/<org>/<repo>/`; the aem.live docs leave that out, and the call then
   answers 400. The repo can differ, the org can't and is always adobecom. Copy a consumer page within its own project: in
   `milo` it loses the fragments, sheets and icons it fetches by path (da-cc `/creativecloud` copied into
   `milo`: 23 requests 404).
   **Or upload a block snippet** when no page uses the block yet: fill in `templates/block-snippet.html`
   and `curl -X POST -H @<(da_auth) -F "data=@page.html;type=text/html" https://admin.da.live/source/<org>/<repo>/drafts/<ldap>/<name>.html`.
4. **Edit if needed.** GET the source, change it, POST it back the same way. Block names are the first
   cell of each block table; metadata is the `Metadata` table.
5. **Preview only. Never publish**, so nothing reaches `.aem.live` by mistake:
   `curl -X POST -H @<(da_auth) https://admin.hlx.page/preview/<org>/<repo>/main/drafts/<ldap>/<name>`.
   Never call preview or publish on anything outside `/drafts/<ldap>/`, and never write to the source
   page.
6. **Open it.** Before and after load the same page with different Milo code:
   - `milo`: the branch is in the hostname (`?milolibs=` does nothing on Milo's own pages).
     `https://stage--milo--adobecom.aem.page/drafts/<ldap>/<name>` vs
     `https://<branch>--milo--adobecom.aem.page/drafts/<ldap>/<name>`; unpushed code:
     `http://localhost:<port>/drafts/<ldap>/<name>` from that checkout's `aem up`. Milo previews open
     without sign-in.
   - Consumer project: `https://main--<repo>--<org>.aem.page/drafts/<ldap>/<name>?milolibs=<stage|branch|local>`.
     These previews answer 401. A person signs in (Sidekick in their browser); for a test browser use
     "Testing a protected `.aem.page`" in `.agents/knowledge/eds-and-da.md`.
   - Add `?martech=off` unless the change is about martech.

A test page is **one foundation, authored throughout**: its `foundation` metadata says C1 or C2, and
every block on it is a block of that foundation, including the blocks the change touches.

- On C2 a block name must be in `C2_BLOCKS`, on C1 in `C1_BLOCKS` (`libs/utils/utils.js`). A C1-only
  name on a C2 page is refused (the pink "is a C1 block" box). Pages that author old names (a site's
  `aside` for `aside-c2`) need renaming in step 4; say so in the writeup.
- **Turn off what the PR doesn't touch**, so its noise can't hide the change: `header: off` /
  `footer: off` in the metadata when the gnav isn't in the diff, and `?martech=off`.
- **Keep what the PR does touch at a realistic size**: the real images, the real copy length, the
  block in the position it has on real pages (the first section, if it's a hero).
- **One page for both sides.** Before and after differ only in the Milo they load.
- **Note the page in the PR writeup** (URL and source page), so a reviewer can open it.
- When testing is done, offer to delete it: `curl -X DELETE -H @<(da_auth) https://admin.hlx.page/preview/<org>/<repo>/main/drafts/<ldap>/<name>`,
  then the same on `https://admin.da.live/source/<org>/<repo>/drafts/<ldap>/<name>.html`.

## 4. Check it before measuring

Open the page in a test browser (Playwright from the milo root) for both sides. The blocks you care
about must end with `data-block-status="loaded"`, their files must be requested from the Milo you
picked (`/libs/blocks/<block>/` or `/libs/c2/blocks/<block>/`), and every 4xx must be explained: a
missing placeholder sheet, an author image the CDN won't serve cross-origin, a site-only JSON file, or
a pricing/sign-in call that refuses a `localhost` origin. Look at a screenshot. Then hand the URLs to
**milo-perf-verify**. It can't sign in, so measure a `milo` draft (or a published page). A good way to quickly check
4xx issues is to compare with stage. If the issue is already on stage, don't waste resources investigating further. 
