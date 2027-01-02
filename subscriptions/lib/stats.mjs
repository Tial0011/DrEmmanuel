/* Daily totals for the dashboard: page views, sign-ups and emails. Only totals are kept, never who someone is. */
import { localDate } from './schedule.mjs';

const SHARDS = 4, MAX_KEYS = 200;
const PAGES = new Set(['/', '/insights/', '/gallery.html', '/subscribe/']);
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit/i;
export const lagosDay = ms => localDate(ms, 'Africa/Lagos');

export function merge(into, add) {
  for (const [group, counts] of Object.entries(add)) {
    const g = (into[group] ??= {});
    for (const [name, n] of Object.entries(counts)) {
      // A full list still counts what it already knows; anything new goes under "other".
      const key = Object.hasOwn(g, name) || Object.keys(g).length < MAX_KEYS ? name : 'other';
      g[key] = (g[key] || 0) + n;
    }
  }
  return into;
}

/* Turns what a page reports into counts, or null when it should not be counted. */
export function readHit(input, { ua = '', country = '', ownHost }) {
  if (!input || typeof input !== 'object' || BOT.test(ua)) return null;
  const path = String(input.path || '').replace(/^\/index\.html$/, '/').replace(/^\/(insights|subscribe)(\/index\.html)?$/, '/$1/').replace(/^\/gallery$/, '/gallery.html');
  if (!PAGES.has(path)) return null;
  const counts = {};
  if (input.post !== undefined) {
    if (typeof input.post !== 'string' || !/^\d{4}-\d\d-\d\d-[a-z0-9-]{1,100}$/.test(input.post)) return null;
    counts.posts = { [input.post]: 1 };
  }
  if (input.view === false) return counts.posts ? counts : null; // a post opened inside a page already counted
  counts.pages = { [path]: 1 };
  let from = '';
  try { from = new URL(input.from).hostname.replace(/^www\./, '').slice(0, 80); } catch { /* typed in, or hidden */ }
  if (from !== ownHost.replace(/^www\./, '')) {
    counts.visits = { all: 1 };
    counts.from = { [from || 'direct']: 1 };
    counts.device = { [/mobi|android|iphone|ipad/i.test(ua) ? 'phone' : 'computer']: 1 };
    if (/^[A-Z]{2}$/.test(country)) counts.country = { [country]: 1 };
  }
  return counts;
}

export function totals(series, group) {
  const out = {};
  for (const day of series) for (const [k, n] of Object.entries(day[group] || {})) out[k] = (out[k] || 0) + n;
  return out;
}
const add = counts => Object.values(counts || {}).reduce((a, b) => a + b, 0);
/* One day as the dashboard's chart needs it. */
export const daily = d => ({ day: d.day, visits: add(d.visits), posts: add(d.posts), joined: d.people?.joined || 0, left: d.people?.left || 0, sent: d.mail?.sent || 0, failed: d.mail?.failed || 0 });

export function createStats({ store, now = Date.now, random = Math.random }) {
  const read = key => store.get(key, { type: 'json' });
  async function add(counts) {
    const day = lagosDay(now());
    for (let attempt = 0; attempt < 6; attempt++) {
      const key = `stats/day/${day}/${Math.floor(random() * SHARDS)}`;
      const old = await store.getWithMetadata(key, { type: 'json' });
      const { modified } = await store.setJSON(key, merge(old?.data || {}, counts), old ? { onlyIfMatch: old.etag } : { onlyIfNew: true });
      if (modified) return true;
    }
    return false;
  }
  /* Folds finished days into one record per month. */
  async function compact() {
    const today = lagosDay(now()), days = new Map();
    for (const { key } of (await store.list({ prefix: 'stats/day/' })).blobs) {
      const day = key.split('/')[2];
      if (day < today) days.set(day, [...(days.get(day) || []), key]);
    }
    for (const [day, keys] of days) {
      const monthKey = `stats/month/${day.slice(0, 7)}`, month = (await read(monthKey)) || {};
      if (!month[day]) {
        month[day] = {};
        for (const key of keys) merge(month[day], (await read(key)) || {});
        await store.setJSON(monthKey, month);
      }
      for (const key of keys) await store.delete(key);
    }
  }
  /* One entry per day, oldest first. Days before counting began are absent. */
  async function range(from, to) {
    const out = {};
    for (const { key } of (await store.list({ prefix: 'stats/month/' })).blobs) {
      const month = key.slice(-7);
      if (month < from.slice(0, 7) || month > to.slice(0, 7)) continue;
      for (const [day, counts] of Object.entries((await read(key)) || {})) if (day >= from && day <= to) out[day] = counts;
    }
    const keys = (await store.list({ prefix: 'stats/day/' })).blobs.map(b => b.key).filter(k => { const d = k.split('/')[2]; return d >= from && d <= to && !out[d]; });
    const parts = await Promise.all(keys.map(read)), live = {};
    keys.forEach((k, i) => merge((live[k.split('/')[2]] ??= {}), parts[i] || {}));
    return Object.entries({ ...out, ...live }).sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, counts]) => ({ day, ...counts }));
  }
  /* The first day with any count, or null. */
  async function began() {
    const months = (await store.list({ prefix: 'stats/month/' })).blobs.map(b => b.key).sort();
    if (months.length) return Object.keys((await read(months[0])) || {}).sort()[0] || null;
    return (await store.list({ prefix: 'stats/day/' })).blobs.map(b => b.key.split('/')[2]).sort()[0] || null;
  }
  return { add, compact, range, began };
}
