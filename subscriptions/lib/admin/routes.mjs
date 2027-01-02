/* What each dashboard button does, and who may press it. */
import { lagosDay } from '../stats.mjs';
import { addDays, CATEGORIES } from '../schedule.mjs';

const OWNER_ONLY = new Set(['subscribers', 'unsubscribe', 'enquiries', 'enquiry']);

export function createRoutes({ content, service, stats, loadPosts, now = Date.now }) {
  const o = service.owner;
  const routes = {
    me: async (b, user) => ({ email: user.email, role: user.role }),
    async overview({ days = 30 }, user) {
      days = [7, 30, 90].includes(days) ? days : 30;
      const today = lagosDay(now()), from = addDays(today, 1 - days);
      const [series, previous, posts, subscribers, enquiries, mail] = await Promise.all([
        stats.range(from, today), stats.range(addDays(from, -days), addDays(from, -1)), loadPosts().catch(() => null), o.count(),
        user.role === 'owner' ? o.waiting() : null, o.lastMail(),
      ]);
      const titles = Object.fromEntries((posts || []).map(p => [p.id, p.title]));
      return { today, from, days, hour: Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', hour: '2-digit', hourCycle: 'h23' }).format(now())), series, previous, titles, subscribers, enquiries, mail,
        todaysPosts: posts && CATEGORIES.map(category => ({ category, title: posts.find(p => p.date === today && p.category === category)?.title || null })) };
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
