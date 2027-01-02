/* Posts and testimonials: changes wait in private storage until Publish puts them all on the site in one update. */
import { createHash } from 'node:crypto';
import { displayTitle, verifyFeed } from './feed-rules.mjs';
import { lagosDay } from '../stats.mjs';

export const FILES = { posts: 'update/insights/posts.json', testimonials: 'update/testimonials.json', marks: 'update/insights/dashboard.json' };
const KINDS = ['post', 'testimonial'];
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
export const fingerprint = value => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 20);
const str = (v, max) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim().slice(0, max) : '');
const json = value => JSON.stringify(value, null, 2) + '\n';

/* The site's own rules, said plainly. */
const PLAIN = [
  [/\.links: health and opportunity/, 'Add at least one source link. Health and opportunity posts need one.'],
  [/\.links: contains duplicate/, 'The same link is listed twice.'],
  [/\.href: signed/, 'One link contains a private key or sign-in code. Use the page’s ordinary public address.'],
  [/\.href/, 'One link is not a public web address. It should start with https://'],
  [/\.links\[\d+\]\.label/, 'Give each link a short name, without web addresses in it.'],
  [/put links in/, 'The text contains a web address. Move it to the links below.'],
  [/HTML and raw markup/, 'The signs < and > can’t be used in a post. Write “less than” or “more than”.'],
  [/personal contact/, 'The text contains an email address, a phone number or something like a password. Please take it out.'],
  [/raw chat/, 'The text contains a working note, such as “do not publish” or “system:”. Please take it out.'],
  [/\.deadline: /, 'Check the deadline date.'],
  [/\.deadlineLabel/, 'Write the deadline in words as well.'],
  [/\.title/, 'Write a title of up to 220 characters.'],
  [/\.excerpt/, 'Write a short summary of up to 420 characters.'],
  [/\.body/, 'Write the post, in up to 100 paragraphs.'],
  [/duplicate title/, 'There is already a post with this title on that day.'],
  [/duplicate editorial copy/, 'This post is the same as another one.'],
  [/\.date/, 'Choose the date.'],
];
const plainly = e => { const found = PLAIN.find(([pattern]) => pattern.test(e.message)); return found ? found[1] : `The site’s checks refused this: ${e.message}`; };

export function readPost(input) {
  const p = input || {}, body = (Array.isArray(p.body) ? p.body : []).map(t => str(t, 9000)).filter(Boolean);
  const post = {
    id: str(p.id, 120), category: p.category, title: str(p.title, 400), date: p.date,
    excerpt: str(p.excerpt, 600) || (body[0] || '').match(/^[\s\S]{1,400}?[.!?](?=\s|$)/)?.[0] || (body[0] || '').slice(0, 400), body,
    links: (Array.isArray(p.links) ? p.links : []).map(l => ({ label: str(l?.label, 300), href: str(l?.href, 1900) })).filter(l => l.label || l.href),
    ...(p.series && { series: p.series }), ...(p.image && { image: p.image }),
    ...(p.category === 'opportunity' && p.deadlineLabel && { ...(p.deadline && { deadline: p.deadline }), deadlineLabel: str(p.deadlineLabel, 300) }),
  };
  try { return verifyFeed({ schemaVersion: 1, posts: [post] }).posts[0]; } catch (e) { fail(plainly(e)); }
}
export function readTestimonial(input) {
  const t = { id: str(input?.id, 40), quote: str(input?.quote, 1200), name: str(input?.name, 120), role: str(input?.role, 200), permission: input?.permission === true };
  if (!t.quote) fail('Write the person’s words.');
  if (!t.name) fail('Write the person’s name.');
  if (!t.role) fail('Write how the person should be described, such as their role.');
  if (!t.permission) fail('Tick the box once the person has agreed to be quoted.');
  return t;
}
/* Testimonials added outside the dashboard have no id yet. */
const withIds = list => list.map(t => (t.id ? t : { id: 't-' + fingerprint([t.quote, t.name]).slice(0, 12), ...t }));

export function createContent({ store, repo, loadLive, now = Date.now, canPublish = true }) {
  const read = key => store.get(key, { type: 'json' });
  const all = async prefix => (await Promise.all((await store.list({ prefix })).blobs.map(b => read(b.key)))).filter(Boolean);
  const draftKey = (kind, id) => `draft/${kind}/${id}`, hiddenKey = (kind, id) => `hidden/${kind}/${id}`;

  async function site() {
    const { sha, keyExpires } = await repo.head();
    const [feed, testimonials, marks] = await Promise.all([repo.readJSON(FILES.posts, sha), repo.readJSON(FILES.testimonials, sha, []), repo.readJSON(FILES.marks, sha, {})]);
    return { sha, keyExpires, posts: feed.posts, testimonials: withIds(testimonials), marks: { removed: marks.removed || [], edited: marks.edited || [] } };
  }
  const listFor = (s, kind) => (kind === 'post' ? s.posts : s.testimonials);

  async function view() {
    const [s, drafts, hidden, log] = await Promise.all([site(), all('draft/'), all('hidden/'), history()]);
    return {
      posts: s.posts.map(p => ({ ...p, shown: displayTitle(p.title, p.body), base: fingerprint(p) })),
      testimonials: s.testimonials.map(t => ({ ...t, base: fingerprint(t) })),
      drafts: drafts.sort((a, b) => a.at - b.at), hidden, history: log, keyExpires: s.keyExpires, canPublish: canPublish && repo.writable, today: lagosDay(now()),
    };
  }

  /* op: save | hide | delete. `base` is the fingerprint of the version the editor was looking at. */
  async function change(user, { kind, op, id, item, base }) {
    if (!KINDS.includes(kind) || !['save', 'hide', 'delete'].includes(op)) fail('Unknown change.');
    if (id !== undefined && id !== null && !/^[a-z0-9-]{1,120}$/.test(id)) fail('Unknown change.');
    const s = await site(), list = listFor(s, kind);
    const hidden = id ? await read(hiddenKey(kind, id)) : null;
    let current = id ? list.find(x => x.id === id) : null;
    if (op === 'save') {
      if (kind === 'post') {
        if (id && !current && !hidden && !(await read(draftKey(kind, id)))) fail('This post is no longer there. Reload the page.', 409);
        // An address, once published, never changes: readers' links and the daily emails depend on it.
        let next = id || `${item?.date}-${item?.category}`;
        if (!id) { const taken = new Set([...list.map(p => p.id), ...(await all('draft/')).map(d => d.id), ...(await all('hidden/')).map(h => h.item.id)]); for (let n = 2; taken.has(next); n++) next = `${item.date}-${item.category}-${n}`; }
        const fixed = current || hidden?.item;
        item = readPost({ ...item, id: next, ...(fixed && { date: fixed.date, category: fixed.category, image: fixed.image, series: fixed.series }) });
        const others = list.filter(p => p.id !== next).concat((await all('draft/post/')).filter(d => d.op === 'save' && d.id !== next && !list.some(p => p.id === d.id)).map(d => d.item));
        try { verifyFeed({ schemaVersion: 1, posts: [...others, item] }); } catch (e) { fail(plainly(e)); }
      } else item = readTestimonial({ ...item, id: id || 't-' + fingerprint([now(), item?.quote, item?.name]).slice(0, 12) });
      id = item.id;
      current = list.find(x => x.id === id) || null;
      if (current && fingerprint(current) === fingerprint(item)) { await store.delete(draftKey(kind, id)); return { ok: true, unchanged: true }; }
    } else {
      if (!id) fail('Unknown change.');
      if (!current) { // never published, or already hidden
        await store.delete(draftKey(kind, id));
        if (op === 'delete') await store.delete(hiddenKey(kind, id));
        return { ok: true };
      }
      item = null;
    }
    const draft = { kind, op, id, item, base: current ? base || fingerprint(current) : null, title: (item || current).title || (item || current).name, by: user.email, at: now() };
    await store.setJSON(draftKey(kind, id), draft);
    return { ok: true, id };
  }
  const discard = async ({ kind, id }) => { if (!KINDS.includes(kind)) fail('Unknown change.'); await store.delete(draftKey(kind, String(id))); return { ok: true }; };

  /* Builds the new files from the newest version of the site, touching only what was changed here. */
  function apply(s, drafts) {
    const posts = new Map(s.posts.map(p => [p.id, p])), testimonials = new Map(s.testimonials.map(t => [t.id, t]));
    const removed = new Set(s.marks.removed), edited = new Set(s.marks.edited), clashes = [], changes = [];
    for (const d of drafts) {
      const map = d.kind === 'post' ? posts : testimonials, current = map.get(d.id) || null;
      const same = d.op === 'save' ? current && fingerprint(current) === fingerprint(d.item) : !current;
      if (!same && (current ? fingerprint(current) : null) !== d.base) { clashes.push(d); continue; }
      changes.push({ kind: d.kind, op: d.op, id: d.id, title: d.title, before: current, after: d.item });
      if (d.op === 'save') map.set(d.id, d.item); else map.delete(d.id);
      if (d.kind === 'post') for (const [set, has] of [[removed, d.op !== 'save'], [edited, d.op === 'save']]) has ? set.add(d.id) : set.delete(d.id);
    }
    let feed;
    try { feed = verifyFeed({ schemaVersion: 1, posts: [...posts.values()] }); } catch (e) { fail(plainly(e)); }
    const files = {};
    if (changes.some(c => c.kind === 'post')) { files[FILES.posts] = json(feed); files[FILES.marks] = json({ removed: [...removed].sort(), edited: [...edited].sort() }); }
    if (changes.some(c => c.kind === 'testimonial')) files[FILES.testimonials] = json([...testimonials.values()]);
    return { files, clashes, changes };
  }

  async function publish(user) {
    const drafts = (await all('draft/')).sort((a, b) => a.at - b.at);
    if (!drafts.length) fail('There is nothing to publish.');
    for (let attempt = 0; attempt < 5; attempt++) {
      const s = await site(), { files, clashes, changes } = apply(s, drafts);
      if (clashes.length) fail(`“${clashes[0].title}” was changed on the site after you edited it. Open it, check it and save it again, or cancel your change.`, 409);
      if (!canPublish || !repo.writable) return { ok: true, test: true, count: changes.length };
      // Hidden items are stored before they leave the site, so a failure can't lose them.
      for (const c of changes) if (c.op === 'hide' && c.before) await store.setJSON(hiddenKey(c.kind, c.id), { kind: c.kind, item: c.before, by: user.email, at: now() });
      const n = op => changes.filter(c => c.op === op).length;
      const words = [['save', 'saved'], ['hide', 'hidden'], ['delete', 'deleted']].filter(([op]) => n(op)).map(([op, w]) => `${n(op)} ${w}`).join(', ');
      const sha = await repo.commit(s.sha, files, `Update site content from the dashboard (${words})`);
      if (!sha) continue; // the morning run, or someone else, published first: start again from their version
      await store.setJSON(`log/${String(now()).padStart(15, '0')}`, { at: now(), by: user.email, sha, changes });
      for (const c of changes) {
        if (c.op !== 'hide') await store.delete(hiddenKey(c.kind, c.id));
        const d = await read(draftKey(c.kind, c.id));
        if (d && d.at === drafts.find(x => x.kind === c.kind && x.id === c.id).at) await store.delete(draftKey(c.kind, c.id)); // keep anything edited meanwhile
      }
      return { ok: true, sha, count: changes.length };
    }
    fail('The site is being updated by someone else. Please try again in a minute.', 503);
  }

  async function history() {
    const keys = (await store.list({ prefix: 'log/' })).blobs.map(b => b.key).sort().reverse();
    for (const key of keys.slice(200)) await store.delete(key);
    return (await Promise.all(keys.slice(0, 20).map(async key => ({ key, ...(await read(key)) })))).map(({ changes, ...e }) => ({ ...e, changes: changes.map(({ kind, op, id, title, before }) => ({ kind, op, id, title, isNew: !before })) }));
  }
  /* Prepares changes that put things back as they were. They still need Publish. */
  async function undo(user, { key }) {
    const entry = /^log\/\d+$/.test(key || '') && (await read(key));
    if (!entry) fail('That change is no longer in the history.', 404);
    const s = await site();
    for (const c of entry.changes) {
      const current = listFor(s, c.kind).find(x => x.id === c.id) || null;
      if (!c.before && !current) continue;
      await store.setJSON(draftKey(c.kind, c.id), { kind: c.kind, op: c.before ? 'save' : 'delete', id: c.id, item: c.before, base: current && fingerprint(current), title: c.title, by: user.email, at: now() });
    }
    return { ok: true };
  }

  /* Has the last publish reached readers? */
  async function isLive() {
    const key = (await store.list({ prefix: 'log/' })).blobs.map(b => b.key).sort().at(-1);
    if (!key) return { live: true };
    const { changes } = await read(key), { posts, home } = await loadLive();
    const shown = new Map(posts.map(p => [p.id, p]));
    const esc = s => s.trim().replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
    const ok = changes.every(c => {
      if (c.kind === 'testimonial') return c.after ? home.includes(esc(c.after.quote)) : !c.before || !home.includes(esc(c.before.quote));
      const p = shown.get(c.id), text = x => fingerprint([x.excerpt, x.body, x.links, x.deadlineLabel]);
      return c.after ? p && p.title === displayTitle(c.after.title, c.after.body) && text(p) === text(c.after) : !p;
    });
    return { live: Boolean(ok) };
  }
  return { view, change, discard, publish, undo, isLive };
}
