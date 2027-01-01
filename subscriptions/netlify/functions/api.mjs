import { isOpen, service, site } from '../../lib/live.mjs';

const routes = {
  subscribe: (s, b) => s.subscribe(b),
  enquiry: (s, b) => s.enquiry(b),
  confirm: (s, b) => s.confirm(b.token),
  preferences: (s, b) => (b.prefs ? s.update(b.token, b.prefs) : s.view(b.token)),
  unsubscribe: (s, b) => s.unsubscribe(b.token),
};

export default async req => {
  const url = new URL(req.url), action = url.pathname.split('/').pop();
  const origin = req.headers.get('origin'), own = new URL(site());
  const allowed = [own.origin, `${own.protocol}//www.${own.host}`].includes(origin);
  const headers = { 'Cache-Control': 'no-store', Vary: 'Origin', ...(allowed && { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' }) };
  const reply = (body, status = 200) => Response.json(body, { status, headers });
  const oneClick = url.searchParams.get('t'); // the unsubscribe button that mail apps show

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method === 'GET' && action === 'unsubscribe' && oneClick) return Response.redirect(`${site()}/subscribe/#manage=${oneClick}`, 302);
  if (req.method !== 'POST' || !Object.hasOwn(routes, action)) return reply({ error: 'Not found.' }, 404);
  if (!isOpen() && action === 'enquiry') return reply({ error: 'Enquiries are not open yet.' }, 503);
  if (!isOpen() && action === 'subscribe') return reply({ error: 'Email sign-up opens soon. Please check back.' }, 503);
  try {
    let body = { token: oneClick };
    if (!oneClick) {
      const text = await req.text();
      if (text.length > 8000) return reply({ error: 'Too much text.' }, 413);
      try { body = JSON.parse(text) || {}; } catch { return reply({ error: 'Please fill in the form.' }, 400); }
    }
    return reply(await routes[action](service(), body));
  } catch (e) {
    if (e.status && !e.mail) return reply({ error: e.message }, e.status);
    console.error(action, e.code || '', e.message);
    return reply({ error: 'We could not do that just now. Please try again later.' }, 502);
  }
};

export const config = {
  path: '/api/:action',
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
