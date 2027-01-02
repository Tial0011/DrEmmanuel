/* The dashboard's web address: checks the sign-in and the request, then runs the action. */
export function createHandler({ signedIn, run }) {
  return async req => {
    const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    const url = new URL(req.url), origin = req.headers.get('origin');
    // Another website must not be able to press buttons here with the owner's sign-in.
    if (req.method !== 'POST' || origin !== url.origin || !/^application\/json/.test(req.headers.get('content-type') || '')) return reply({ error: 'Not found.' }, 404);
    try {
      const user = await signedIn();
      if (!user) return reply({ error: 'Please sign in.' }, 401);
      const text = await req.text();
      if (text.length > 400_000) return reply({ error: 'That is too much text.' }, 413);
      let body;
      try { body = JSON.parse(text || '{}'); } catch { body = null; }
      if (!body || typeof body !== 'object') return reply({ error: 'Please try again.' }, 400);
      return reply(await run(url.pathname.split('/').pop(), body, user));
    } catch (e) {
      if (e.status) return reply({ error: e.message }, e.status);
      console.error('dashboard', e.github || '', e.message);
      if (e.github === 401) return reply({ error: 'The access key for the website has expired or been removed. Ask Alexander for a new one.' }, 502);
      if (e.github === 403 || e.github === 404) return reply({ error: 'GitHub refused the change. The access key may not allow it, or GitHub is busy. Try again in a few minutes.' }, 502);
      return reply({ error: 'That didn’t work just now. Nothing was lost. Please try again.' }, 502);
    }
  };
}
