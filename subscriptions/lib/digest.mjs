/* Chooses the posts for one email, and writes the email. */
import { PERIOD_DAYS, addDays, describe, localDate } from './schedule.mjs';

const LOOKBACK = 45;
const LABEL = { thought: 'Thought for the Day', health: 'Health', opportunity: 'Opportunity' };
const WORD = { thought: ['thought', 'thoughts'], health: ['health post', 'health posts'], opportunity: ['opportunity', 'opportunities'] };
const closed = (p, now) => p.category === 'opportunity' && ((p.deadline && Date.parse(p.deadline) <= now) || /\bclosed\b/i.test(p.deadlineLabel || ''));

/* `sub.from[category]` is the date after which that category counts as new, and is
   absent until its first email. Ids are remembered too, so a post that reaches the
   site late is still sent once. */
export function choose(posts, sub, now) {
  const today = localDate(now, 'Africa/Lagos');
  const sent = new Set(sub.sent), from = { ...sub.from }, items = [];
  for (const cat of sub.cats) {
    const pool = posts.filter(p => p.category === cat && p.date <= today);
    const newest = pool.reduce((m, p) => (p.date > m ? p.date : m), '');
    if (!newest) continue;
    from[cat] ??= sub.freq === 'daily' ? addDays(newest, -1) : addDays(today, -PERIOD_DAYS[sub.freq]);
    items.push(...pool.filter(p => p.date > from[cat] && p.date > addDays(today, -LOOKBACK) && !sent.has(p.id) && !closed(p, now))
      .sort((a, b) => b.date.localeCompare(a.date)));
  }
  const oldest = addDays(today, -LOOKBACK);
  return { items, from, sent: [...sub.sent, ...items.map(p => p.id)].filter(id => id.slice(0, 10) > oldest) };
}

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const isCaps = s => s === s.toUpperCase() && /[A-Z]{3}/.test(s);
const day = (d, o = { day: 'numeric', month: 'long', year: 'numeric' }) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...o }).format(new Date(d + 'T00:00:00Z'));
const list = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1));

const shell = (body, footer) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"></head>
<body style="margin:0;background:#e4f1fe;color:#071a33;font-family:'Helvetica Neue',Arial,sans-serif;font-size:17px;line-height:1.6">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff">
<tr><td style="padding:18px 24px;background:#071a33;color:#fff;font-weight:bold">Dr. Emmanuel A. Owolabi</td></tr>
${body}
<tr><td style="padding:22px 24px;border-top:1px solid #c9d5e2;color:#33435a;font-size:14px">${footer}</td></tr>
</table></td></tr></table></body></html>`;
const button = (href, text) => `<a href="${esc(href)}" style="display:inline-block;padding:13px 22px;background:#071a33;color:#fff;font-weight:bold;text-decoration:none">${esc(text)}</a>`;

export function confirmEmail({ prefs, link }) {
  const what = list(prefs.cats.map(c => LABEL[c]));
  return {
    subject: 'Please confirm your daily posts',
    html: shell(`<tr><td style="padding:28px 24px"><h1 style="margin:0 0 12px;font-size:26px;line-height:1.2">One tap and you’re in</h1><p>You asked to receive ${esc(what)} posts ${esc(describe(prefs))}.</p><p>${button(link, 'Confirm my subscription')}</p></td></tr>`,
      'The link works for 48 hours. If you didn’t ask for this, ignore this email and you won’t hear from us again.'),
    text: `You asked to receive ${what} posts from Dr. Emmanuel A. Owolabi ${describe(prefs)}.\n\nConfirm: ${link}\n\nThe link works for 48 hours. If you didn't ask for this, ignore this email.`,
  };
}

export function digestEmail({ items, sub, site, manageUrl, unsubscribeUrl }) {
  const full = sub.freq === 'daily' && items.length <= 6;
  const url = p => `${site}/insights/#post/${encodeURIComponent(p.id)}`;
  const counts = sub.cats.map(c => [c, items.filter(p => p.category === c).length]).filter(([, n]) => n);
  const summary = list(counts.map(([c, n]) => `${n} ${WORD[c][n > 1 ? 1 : 0]}`));
  const lead = items[0];
  const subject = sub.freq === 'daily'
    ? (isCaps(lead.title) ? `Today’s ${list(counts.map(([c, n]) => WORD[c][n > 1 ? 1 : 0]))}, ${day(items.reduce((m, p) => (p.date > m ? p.date : m), ''))}` : lead.title)
    : `Your ${{ weekly: 'weekly', biweekly: 'two-week', monthly: 'monthly' }[sub.freq]} posts: ${summary}`;
  const due = p => (p.category !== 'opportunity' ? '' : p.deadline && p.deadlineLabel ? `Deadline: ${p.deadlineLabel}` : 'Deadline not verified. Confirm dates at the official source.');
  const colour = { thought: '#ffc21a', health: '#a9d4fb', opportunity: '#00a99d' };

  let previous = '';
  const rows = items.map(p => {
    const head = p.category === previous ? '' : `<tr><td style="padding:10px 24px;background:${colour[p.category]};font-weight:bold">${LABEL[p.category]}</td></tr>`;
    previous = p.category;
    const d = due(p);
    const body = full
      ? p.body.map(t => (isCaps(t) && t.length < 120 ? `<h3 style="margin:22px 0 6px;font-size:16px">${esc(t)}</h3>` : `<p style="margin:0 0 12px">${esc(t)}</p>`)).join('')
        + (p.links.length ? `<p style="margin:18px 0 4px;font-weight:bold">Sources and links</p><ul style="margin:0 0 14px;padding-left:20px">${p.links.map(l => `<li><a href="${esc(l.href)}" style="color:#00524d">${esc(l.label)}</a></li>`).join('')}</ul>` : '')
      : `<p style="margin:0 0 10px">${esc(p.excerpt)}</p>`;
    return `${head}<tr><td style="padding:22px 24px 14px"><p style="margin:0 0 4px;color:#33435a;font-size:14px">${day(p.date)}</p><h2 style="margin:0 0 10px;font-size:${full ? 23 : 19}px;line-height:1.25"><a href="${esc(url(p))}" style="color:#071a33;text-decoration:none">${esc(p.title)}</a></h2>${d ? `<p style="margin:0 0 12px;font-weight:bold">${esc(d)}</p>` : ''}${body}<p style="margin:0 0 8px"><a href="${esc(url(p))}" style="color:#00524d;font-weight:bold">${full ? 'Open on the site' : 'Read the post'}</a></p></td></tr>`;
  }).join('\n');

  const note = sub.cats.includes('health') ? 'Health posts are general information and do not replace advice from your own clinician. ' : '';
  return {
    subject,
    html: shell(rows, `${note}You get these posts ${esc(describe(sub))} because you subscribed at ${esc(new URL(site).host)}.<br><br><a href="${esc(manageUrl)}" style="color:#00524d">Change what you get, or when</a> &nbsp; <a href="${esc(manageUrl)}" style="color:#00524d">Unsubscribe</a>`),
    text: items.map(p => [`${LABEL[p.category].toUpperCase()} | ${day(p.date)}`, p.title, due(p), full ? p.body.join('\n\n') : p.excerpt, ...(full ? p.links.map(l => `${l.label}: ${l.href}`) : []), url(p)].filter(Boolean).join('\n\n')).join('\n\n----------\n\n')
      + `\n\n----------\n\n${note}Change or stop these emails: ${manageUrl}`,
    headers: { 'List-Unsubscribe': `<${unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}
