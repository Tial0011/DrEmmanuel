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
| `netlify/functions/tick.mjs` | Every half hour, starts a delivery if anyone is due |
| `netlify/functions/deliver.mjs` | Sends the emails that are due, through Resend |
| `lib/` | The schedule, the choice of posts, the emails and the storage (Netlify Blobs) |

## Settings (Netlify, environment variables)

| Name | Needed | Value |
|---|---|---|
| `RESEND_API_KEY` | yes | Sign-up stays closed until this is set. Redeploy after setting it. |
| `MAIL_FROM` | no | Default `Dr. Emmanuel Owolabi <daily@dremmanuelowolabi.com>`. The domain must be verified in Resend. |
| `MAIL_REPLY_TO` | no | Where replies go |
| `ENQUIRY_TO` | no | Who receives the homepage enquiries. Default: the Gmail inbox that hello@ also forwards to. |

## Behaviour worth knowing

- An address is stored only after its owner opens the confirmation link. Unsubscribing deletes it.
- A daily email waits up to six hours when the day's posts are late. Missed posts go in the next one.
- Closed opportunities are left out. No post is sent twice to the same reader.
- Enquiries are emailed on and not stored. At most 40 a day, and 5 from one address, are accepted.
- If Resend's daily limit is reached, the remaining readers stay queued and are emailed once it resets.

Run `npm install && npm test` in this folder before you deploy it.
