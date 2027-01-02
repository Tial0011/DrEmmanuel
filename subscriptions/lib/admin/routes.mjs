/* What each dashboard button does, and who may press it. */
import { daily, lagosDay, totals } from '../stats.mjs';
import { addDays, CATEGORIES } from '../schedule.mjs';

const OWNER_ONLY = new Set(['subscribers', 'unsubscribe', 'enquiries', 'enquiry', 'growth']);
const PERIODS = [7, 30, 90, 364]; // the last is a year in whole weeks

export function createRoutes({ content, service, stats, health, loadPosts, now = Date.now }) {
  const o = service.owner;
  const routes = {
    me: async (b, user) => ({ email: user.email, role: user.role }),
    async overview({ days = 30 }, user) {
      days = PERIODS.includes(days) ? days : 30;
      const today = lagosDay(now()), from = addDays(today, 1 - days);
      const [both, began, posts, subscribers, enquiries, mail, site] = await Promise.all([
        stats.range(addDays(from, -days), today), stats.began(), loadPosts().catch(() => null), o.count(),
        user.role === 'owner' ? o.waiting() : null, o.lastMail(), health.summary(),
      ]);
      const series = both.filter(d => d.day >= from), previous = both.filter(d => d.day < from), known = new Map((posts || []).map(p => [p.id, p]));
      const opened = totals(series, 'posts'), kinds = {};
      for (const [id, n] of Object.entries(opened)) { const kind = known.get(id)?.category; if (kind) kinds[kind] = (kinds[kind] || 0) + n; }
      const top = Object.entries(opened).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([id, n]) => ({ id, n, title: known.get(id)?.title || id }));
      return { today, from, days, began, site, subscribers, enquiries, mail, top, kinds,
        hour: Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', hour: '2-digit', hourCycle: 'h23' }).format(now())),
        series: series.map(daily), previous: previous.map(daily),
        sources: totals(series, 'from'), country: totals(series, 'country'), device: totals(series, 'device'),
        todaysPosts: posts && CATEGORIES.map(category => ({ category, title: posts.find(p => p.date === today && p.category === category)?.title || null })) };
    },
    /* How often each post was opened in the past year. */
    async reads() { const today = lagosDay(now()); return { reads: totals(await stats.range(addDays(today, -364), today), 'posts'), began: await stats.began() }; },
    async growth() {
      const today = lagosDay(now()), list = (await stats.range(addDays(today, -29), today)).map(daily);
      return { joined: list.reduce((a, d) => a + d.joined, 0), left: list.reduce((a, d) => a + d.left, 0) };
    },
    content: () => content.view(),
    change: (b, user) => content.change(user, b),
    discard: b => content.discard(b),
    publish: (b, user) => content.publish(user),
    undo: (b, user) => content.undo(user, b),
    live: () => content.isLive(),
    subscribers: async () => ({ list: await o.subscribers() }),
    unsubscribe: b => o.remove(b.id),
    enquiries: async () => ({ list: await o.enquiries() }),
    enquiry: b => o.enquiry(b.key, b.action),
  };
  return async (action, body, user) => {
    if (!user?.role) throw Object.assign(new Error('This account can’t use the dashboard.'), { status: 403 });
    if (!Object.hasOwn(routes, action)) throw Object.assign(new Error('Not found.'), { status: 404 });
    if (OWNER_ONLY.has(action) && user.role !== 'owner') throw Object.assign(new Error('Only Dr. Owolabi can see this.'), { status: 403 });
    return routes[action](body, user);
  };
}
