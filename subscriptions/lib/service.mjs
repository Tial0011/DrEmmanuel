/* Sign-up, preferences and delivery. Storage, mail and clock are passed in, so tests can supply their own. */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { describe, localDate, nextSlot, readEmail, readPrefs } from './schedule.mjs';
import { choose, confirmEmail, digestEmail } from './digest.mjs';
import { enquiryEmail, readEnquiry } from './enquiry.mjs';

const HOUR = 3_600_000;
const WAIT_FOR_POSTS = 6 * HOUR; // how long a daily email waits when the day's posts are late
const reject = (status, message) => { throw Object.assign(new Error(message), { status }); };
const dueKey = (slot, id) => `due/${new Date(slot).toISOString().slice(0, 16)}/${id}`;
const pick = ({ cats, freq, time, tz, weekday, monthday }) => ({ cats, freq, time, tz, weekday, monthday });

/* store: a strongly consistent Netlify Blobs store. send(message, key) throws {code} when Resend refuses. */
export function createService({ store, send, loadPosts, site, api, now = Date.now, sleep = ms => new Promise(r => setTimeout(r, ms)), maxConfirmations = 60, maxEnquiries = 40, enquiryTo, log = console.log, count = async () => {} }) {
  let secret;
  async function sign(text) {
    if (!secret) {
      await store.set('config/secret', randomBytes(32).toString('hex'), { onlyIfNew: true });
      secret = await store.get('config/secret');
    }
    return createHmac('sha256', secret).update(text).digest('base64url');
  }
  async function verify(text, signature) {
    const good = Buffer.from(await sign(text)), given = Buffer.from(String(signature));
    return good.length === given.length && timingSafeEqual(good, given);
  }
  const idOf = async email => (await sign('id:' + email)).slice(0, 32);
  const manageToken = async id => `${id}.${await sign('manage:' + id)}`;
  async function idFrom(token) {
    const [id, signature] = String(token || '').split('.');
    if (!id || !signature || !(await verify('manage:' + id, signature))) reject(400, 'This link is not valid. Use the link in your latest email.');
    return id;
  }
  const manageUrl = token => `${site}/subscribe/#manage=${token}`;

  /* The queue entry is written before the record, so a crash can leave a spare entry but never a subscriber without one. */
  async function save(id, sub, slot, options) {
    const old = sub.slot;
    await store.set(dueKey(slot, id), '');
    const { modified } = await store.setJSON(`sub/${id}`, { ...sub, slot }, options);
    if (modified && old && old !== slot) await store.delete(dueKey(old, id));
    return modified;
  }

  async function subscribe(input) {
    if (input?.company) return { ok: true }; // filled in only by bots
    const email = readEmail(input?.email), prefs = readPrefs(input);
    const id = await idOf(email), today = new Date(now()).toISOString().slice(0, 10);
    const count = Number(await store.get(`confirm/${today}/${id}`)) || 0;
    if (count >= 3) reject(429, 'We have already sent you three emails today. Please check your spam folder.');
    if (!count && (await store.list({ prefix: `confirm/${today}/` })).blobs.length >= maxConfirmations) reject(503, 'Sign-ups are very busy today. Please try again tomorrow.');
    await store.set(`confirm/${today}/${id}`, String(count + 1));
    const payload = Buffer.from(JSON.stringify({ email, prefs, exp: now() + 48 * HOUR })).toString('base64url');
    const link = `${site}/subscribe/#confirm=${payload}.${await sign('confirm:' + payload)}`;
    await send({ to: email, ...confirmEmail({ prefs, link }) }, `confirm/${id}/${today}/${count}`);
    return { ok: true };
  }

  /* Passes an enquiry on to Emmanuel, and keeps it for the dashboard for a year. */
  async function enquiry(input) {
    if (input?.company) return { ok: true }; // filled in only by bots
    const form = readEnquiry(input), today = new Date(now()).toISOString().slice(0, 10);
    const sender = await idOf(form.email), prefix = `enquiry/${today}/`;
    const keys = (await store.list({ prefix })).blobs.map(b => b.key);
    if (keys.length >= maxEnquiries || keys.filter(k => k.startsWith(prefix + sender)).length >= 5) reject(429, 'Too many enquiries have been sent today.');
    // The same enquiry sent twice, such as by a double tap, arrives once.
    const fingerprint = (await sign('enquiry:' + JSON.stringify(form))).slice(0, 16);
    // Stored first, so an enquiry survives even if the email fails. A second try has the same key.
    await store.setJSON(`inbox/${today}/${sender}-${fingerprint}`, { ...form, at: now(), done: false }, { onlyIfNew: true });
    await send({ to: enquiryTo, ...enquiryEmail(form, site) }, `enquiry/${today}/${sender}/${fingerprint}`);
    await store.set(`${prefix}${sender}-${fingerprint}`, '');
    return { ok: true };
  }

  async function confirm(token) {
    const [payload, signature] = String(token || '').split('.');
    if (!payload || !signature || !(await verify('confirm:' + payload, signature))) reject(400, 'This link is not valid. Please subscribe again.');
    const { email, prefs, exp } = JSON.parse(Buffer.from(payload, 'base64url'));
    if (exp < now()) reject(410, 'This link has expired. Please subscribe again.');
    const id = await idOf(email);
    const current = await store.get(`sub/${id}`, { type: 'json' });
    if (current) await change(id, prefs);
    else {
      await save(id, { email, ...prefs, from: {}, sent: [], since: now() }, nextSlot(prefs, now()));
      await count({ people: { joined: 1 } });
    }
    return view(id);
  }

  async function change(id, prefs) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const entry = await store.getWithMetadata(`sub/${id}`, { type: 'json' });
      if (!entry) reject(404, 'This address is not subscribed.');
      const { email, from, sent, since, slot, last } = entry.data;
      const keep = entry.data.freq === prefs.freq && entry.data.weekday === prefs.weekday;
      const kept = Object.fromEntries(prefs.cats.filter(c => from[c]).map(c => [c, from[c]]));
      const next = { email, ...prefs, from: kept, sent, since, slot, ...(keep && last && { last }) };
      if (await save(id, next, nextSlot(next, now()), { onlyIfMatch: entry.etag })) return;
    }
    reject(503, 'Please try again in a minute.');
  }

  async function view(id) {
    const sub = await store.get(`sub/${id}`, { type: 'json' });
    if (!sub) reject(404, 'This address is not subscribed.');
    return { ok: true, token: await manageToken(id), email: sub.email, prefs: pick(sub), summary: describe(sub), next: new Date(sub.slot).toISOString() };
  }

  async function remove(id, sub) {
    await store.delete(`sub/${id}`); await store.delete(dueKey(sub.slot, id));
    await count({ people: { left: 1 } });
  }

  async function unsubscribe(token) {
    const id = await idFrom(token);
    const sub = await store.get(`sub/${id}`, { type: 'json' });
    if (sub) await remove(id, sub);
    return { ok: true };
  }

  const due = async () => {
    const limit = dueKey(now(), '~');
    return (await store.list({ prefix: 'due/' })).blobs.map(b => b.key).filter(k => k <= limit).sort();
  };

  async function deliverOne(key, posts) {
    const [, minute, id] = key.split('/');
    const sub = await store.get(`sub/${id}`, { type: 'json' });
    if (!sub || dueKey(sub.slot, id) !== key) { await store.delete(key); return 'stale'; }
    const result = choose(posts, sub, now());
    if (result.items.length) {
      const token = await manageToken(id);
      const message = digestEmail({ items: result.items, sub, site, manageUrl: manageUrl(token), unsubscribeUrl: `${api}/api/unsubscribe?t=${token}` });
      try {
        // The same key for the same slot means that a repeated run cannot send the email twice.
        await send({ to: sub.email, ...message }, `digest/${id}/${minute}`);
      } catch (e) {
        if (e.code === 'invalid_idempotent_request') { /* this slot's email has already gone */ }
        else if (e.code === 'validation_error' && e.status === 422) { log('address refused', id); result.sent = sub.sent; result.from = sub.from; result.refused = true; }
        else throw e;
      }
    } else if (sub.freq === 'daily' && now() - sub.slot < WAIT_FOR_POSTS) return 'waiting';
    for (let attempt = 0; attempt < 4; attempt++) {
      const entry = await store.getWithMetadata(`sub/${id}`, { type: 'json' });
      if (!entry) { await store.delete(key); break; } // unsubscribed meanwhile
      const fresh = { ...entry.data, sent: result.sent, from: { ...result.from, ...entry.data.from } };
      for (const c of Object.keys(fresh.from)) if (!fresh.cats.includes(c)) delete fresh.from[c];
      const moved = fresh.slot !== sub.slot; // preferences changed meanwhile, so the next slot is already set
      if (!moved) fresh.last = localDate(sub.slot, sub.tz);
      if (await save(id, fresh, moved ? fresh.slot : nextSlot(fresh, now()), { onlyIfMatch: entry.etag })) break;
    }
    return result.refused ? 'refused' : result.items.length ? 'sent' : 'empty';
  }

  async function deliver({ budgetMs = 13 * 60_000, perSecond = 6 } = {}) {
    const started = now(), tally = {};
    const keys = await due();
    if (!keys.length) return tally;
    const posts = await loadPosts();
    for (const key of keys) {
      if (now() - started > budgetMs) break;
      let outcome;
      for (let attempt = 0; attempt < 4; attempt++) {
        try { outcome = await deliverOne(key, posts); break; } catch (e) {
          outcome = e.code || 'error';
          if (['daily_quota_exceeded', 'monthly_quota_exceeded'].includes(e.code) || e.status === 401 || e.status === 403) {
            await record(tally, outcome);
            log('Delivery stopped. Everyone not yet reached stays in the queue.', outcome, e.message);
            return { ...tally, stopped: outcome };
          }
          await sleep(1000 * 2 ** attempt); // busy or unreachable: try again, then leave it for the next run
        }
      }
      tally[outcome] = (tally[outcome] || 0) + 1;
      if (outcome === 'sent') await sleep(1000 / perSecond);
    }
    await record(tally);
    return tally;
  }
  /* What the dashboard shows about emails. `waiting` and `empty` are normal; anything else unsent is a failure. */
  async function record(tally, stopped) {
    const { sent = 0, waiting, empty, stale, ...rest } = tally, failed = Object.values(rest).reduce((a, b) => a + b, 0);
    if (!sent && !failed && !stopped) return;
    await count({ mail: { ...(sent && { sent }), ...(failed && { failed }) } });
    await store.setJSON('mail/last', { at: now(), sent, failed, ...(stopped && { stopped }) });
  }

  async function tidy() {
    const today = new Date(now()).toISOString().slice(0, 10);
    for (const prefix of ['confirm/', 'enquiry/']) for (const { key } of (await store.list({ prefix })).blobs) if (key.split('/')[1] < today) await store.delete(key);
    const yearAgo = new Date(now() - 365 * 24 * HOUR).toISOString().slice(0, 10);
    for (const { key } of (await store.list({ prefix: 'inbox/' })).blobs) if (key.split('/')[1] < yearAgo) await store.delete(key);
  }

  /* For the dashboard. Only its signed-in owner reaches the lists. */
  const records = async prefix => (await Promise.all((await store.list({ prefix })).blobs.map(async ({ key }) => ({ key, data: await store.get(key, { type: 'json' }) })))).filter(r => r.data);
  const owner = {
    subscribers: async () => (await records('sub/')).map(({ key, data }) => ({ id: key.slice(4), email: data.email, cats: data.cats, freq: data.freq, summary: describe(data), since: data.since, next: data.slot })).sort((a, b) => b.since - a.since),
    count: async () => (await store.list({ prefix: 'sub/' })).blobs.length,
    async remove(id) {
      const sub = /^[\w-]{32}$/.test(id || '') && (await store.get(`sub/${id}`, { type: 'json' }));
      if (!sub) reject(404, 'That subscriber is no longer on the list.');
      await remove(id, sub);
      return { ok: true };
    },
    enquiries: async () => (await records('inbox/')).map(({ key, data }) => ({ key, ...data })).sort((a, b) => b.at - a.at),
    waiting: async () => (await records('inbox/')).filter(r => !r.data.done).length,
    async enquiry(key, action) {
      const entry = /^inbox\/[\w/-]+$/.test(key || '') && (await store.get(key, { type: 'json' }));
      if (!entry) reject(404, 'That enquiry is no longer there.');
      if (action === 'delete') await store.delete(key); else await store.setJSON(key, { ...entry, done: action === 'done' });
      return { ok: true };
    },
    lastMail: () => store.get('mail/last', { type: 'json' }),
  };

  return {
    owner,
    subscribe, enquiry, confirm, unsubscribe, deliver, tidy, due,
    view: async token => view(await idFrom(token)),
    update: async (token, input) => { const id = await idFrom(token); await change(id, readPrefs(input)); return view(id); },
    jobKey: () => sign('job'),
    isJob: key => verify('job', key),
  };
}
