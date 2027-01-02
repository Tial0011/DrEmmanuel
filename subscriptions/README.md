# Daily posts by email

Readers choose Thought, Health and Opportunity posts, a frequency, a time and a time zone.
The form is on `/insights/#subscribe`; `/subscribe/` is where the links in the emails lead.
Both use `js/subscribe.js` and `css/subscribe.css`.

This folder is a separate Netlify project, `emmanuel-daily-posts`, in Emmanuel's own Netlify
account. The main site's hosting is unchanged, and publishing a post needs no extra step here:
each delivery reads the posts inside `https://dremmanuelowolabi.com/insights/`, so titles match the
site, or `update/insights/posts.json` if that fails.

| Part | What it does |
|---|---|
| `netlify/functions/api.mjs` | Subscribe, confirm, change choices, unsubscribe, and pass on homepage enquiries |
| `netlify/functions/tick.mjs` | Every half hour, checks that the website answers and starts a delivery if anyone is due |
| `netlify/functions/deliver.mjs` | Sends the emails that are due, through Resend |
| `lib/` | The schedule, the choice of posts, the emails and the storage (Netlify Blobs) |

## Settings (Netlify, environment variables)

| Name | Needed | Value |
|---|---|---|
| `ADMIN_OWNERS` | for the dashboard | Google addresses, separated by commas, that see everything |
| `ADMIN_EDITORS` | no | Google addresses that manage posts and kind words, but don't see subscribers or enquiries |
| `SITE_GITHUB_TOKEN` | for the dashboard | Fine-grained key for this repository only, with Contents: read and write. Without it, Publish only checks. |
| `RESEND_API_KEY` | yes | Sign-up stays closed until this is set. Redeploy after setting it. |
| `MAIL_FROM` | no | Default `Dr. Emmanuel Owolabi <daily@dremmanuelowolabi.com>`. The domain must be verified in Resend. |
| `MAIL_REPLY_TO` | no | Where replies go |
| `ENQUIRY_TO` | no | Who receives the homepage enquiries. Default: the Gmail inbox that hello@ also forwards to. |

## Behaviour worth knowing

- An address is stored only after its owner opens the confirmation link. Unsubscribing deletes it.
- A daily email waits up to six hours when the day's posts are late. Missed posts go in the next one.
- Closed opportunities are left out. No post is sent twice to the same reader.
- Enquiries are emailed on, and kept for the dashboard for 12 months. At most 40 a day, and 5 from one address, are accepted.
- If Resend's daily limit is reached, the remaining readers stay queued and are emailed once it resets.

## The dashboard, at `/admin/`

| Part | What it does |
|---|---|
| `public/admin/` | The screens. `npm run build` adds the sign-in code. |
| `netlify/functions/admin.mjs` | Checks the sign-in on every request, then runs the action in `lib/admin/routes.mjs` |
| `netlify/functions/identity.mjs` | Refuses accounts that are not on the list. Sign-in is Netlify Identity with Google. |
| `netlify/functions/seen.mjs`, `lib/stats.mjs` | Count views sent by `js/count.js` on the site. Only daily totals are kept. |
| `lib/health.mjs` | The half-hourly check of the website. Kept for 90 days. |
| `lib/admin/content.mjs` | Changes wait in private storage. Publish puts them all in one commit on the newest `main`. |

- Publishing changes only `update/insights/posts.json`, `update/testimonials.json` and `update/insights/dashboard.json`.
  The site's own Netlify project then rebuilds the pages (`/netlify.toml`).
- `dashboard.json` lists the ids of posts edited or removed here, so that `build.mjs --merge` leaves them alone.
- A commit is never forced. If someone else published first, the change is applied to their version. If they changed
  the same post, Publish stops and says so.
- A preview deploy can do everything except change the site, but it shows the real subscribers and enquiries.
- `lib/admin/feed-rules.mjs` is a copy of `scripts/insights/build.mjs`. Copy it again after changing that file; a test checks.

Run `npm install && npm test` in this folder before you deploy it.
