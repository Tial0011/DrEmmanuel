# Insights archive workflow

The archive is part of the DrEmmanuel portfolio. The only approved feed source is
`update/insights/posts.json`; reviewed daily editions go in
`update/insights/inbox/`. Do not add raw chats, private links, or unapproved
artwork.

Archive cards and article views use shared category templates for Thoughts,
Health and Opportunities, so new feed entries reuse their category layout. In
health posts, a line such as `⚠️ WARNING SIGNS` starts the highlighted warning
box. In opportunity posts, headings such as `HOW TO APPLY` or `Eligibility`
start a new section. The page shows every title in title case; `posts.json` keeps
the original. If an acronym loses its capitals, add it to the list in `build.mjs`.

Each Thought has a Share button that turns it into a story-size picture with the
site link and handle at the bottom (`js/share-thought.js`). The picture is drawn
in the reader's browser, so new thoughts get it without extra work.

## Validate and preview the initial archive

From the repository root, run:

```sh
node scripts/insights/test.mjs
node scripts/insights/build.mjs --check update/insights/posts.json
node scripts/insights/build.mjs
```

The builder creates `insights/index.html`. It validates the complete feed before
writing and replaces the generated page only after a successful build. Approved
posts are published at `https://dremmanuelowolabi.com/insights/`. The same command also
rebuilds the homepage `index.html`, which shows the newest post of each kind, so commit both pages.

## Add a reviewed edition

1. Put one editor-approved JSON edition in `update/insights/inbox/`, for example
   `update/insights/inbox/2026-12-05.json`.
2. Merge it into a candidate feed:

   ```sh
   node scripts/insights/build.mjs --merge update/insights/posts.next.json update/insights/posts.json update/insights/inbox/2026-12-05.json
   node scripts/insights/build.mjs --check update/insights/posts.next.json
   ```

3. Review the candidate diff and editorial/medical sources. Replace
   `update/insights/posts.json` with the candidate only after approval, then
   rebuild and test:

   ```sh
   node scripts/insights/test.mjs
   node scripts/insights/build.mjs
   ```

The last feed remains unchanged if validation fails. A repeated edition
replaces matching stable IDs instead of duplicating them. Corrections must keep
the original ID and date; a conflicting correction fails validation. Keep
reviewed edition files in the inbox until their updates are confirmed, then
remove them from the next change.

The archive links each post with a stable `#post/<id>` URL. Opportunity records
without a verified deadline show a status reminder, not an apply action.
Expired opportunities are labelled closed; application source links are
renamed to archived details or a status-check link.

No automatic publication or chat scraping is configured. New editions remain
manual changes and must be reviewed before they are merged into the public feed.
