/* Counts a page view. Nothing about the visitor is stored: no address, no cookie, no identifier. */
import { site, stats } from '../../lib/live.mjs';
import { readHit } from '../../lib/stats.mjs';

export default async (req, context) => {
  const own = new URL(site()), done = new Response(null, { status: 204 });
  if (req.method !== 'POST' || ![own.origin, `${own.protocol}//www.${own.host}`].includes(req.headers.get('origin'))) return done;
  try {
    const text = await req.text();
    const counts = text.length < 2000 && readHit(JSON.parse(text), { ua: req.headers.get('user-agent') || '', country: context.geo?.country?.code, ownHost: own.hostname });
    if (counts) await stats().add(counts);
  } catch (e) { console.warn('view not counted', e.message); }
  return done;
};

export const config = { path: '/api/seen', rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
