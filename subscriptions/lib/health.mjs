/* Checks every half hour that the website answers, and how fast, and keeps the results for the dashboard. */
import { addDays } from './schedule.mjs';
import { lagosDay } from './stats.mjs';

const KEEP = 90;
/* visit(): loads the homepage and returns its text, or throws. */
export function createHealth({ store, visit, now = Date.now, timer = () => performance.now() }) {
  const read = key => store.get(key, { type: 'json' });
  async function attempt() {
    const start = timer();
    try { return { ok: (await visit()).includes('</html>'), ms: Math.round(timer() - start) }; } catch { return { ok: false, ms: null }; }
  }
  async function check() {
    let result = await attempt();
    if (!result.ok) result = await attempt(); // one lost connection is not an outage
    const at = now(), key = `health/${lagosDay(at)}`, day = (await read(key)) || { checks: 0, ok: 0, ms: 0, down: [] };
    day.checks++;
    if (result.ok) { day.ok++; day.ms += result.ms; } else day.down.push(at);
    await store.setJSON(key, day);
    await store.setJSON('health-last', { at, ...result });
    return result;
  }
  async function tidy() {
    const oldest = addDays(lagosDay(now()), -KEEP);
    for (const { key } of (await store.list({ prefix: 'health/' })).blobs) if (key.slice(7) < oldest) await store.delete(key);
  }
  async function summary(days = 30) {
    const from = addDays(lagosDay(now()), 1 - days), last = await read('health-last');
    if (!last) return null;
    const keys = (await store.list({ prefix: 'health/' })).blobs.map(b => b.key).filter(k => k.slice(7) >= from).sort();
    const list = (await Promise.all(keys.map(read))).filter(Boolean), add = name => list.reduce((a, d) => a + d[name], 0);
    return { last, since: keys[0]?.slice(7), checks: add('checks'), ok: add('ok'), ms: add('ok') ? Math.round(add('ms') / add('ok')) : null, down: list.flatMap(d => d.down).slice(-5).reverse() };
  }
  return { check, tidy, summary };
}
