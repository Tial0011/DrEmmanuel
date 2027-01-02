import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { getStore } from '@netlify/blobs';
import { BlobsServer } from '@netlify/blobs/server';
import { isListed, roleOf } from '../lib/admin/access.mjs';
import { createContent, FILES } from '../lib/admin/content.mjs';
import { createHandler } from '../lib/admin/handle.mjs';
import { createRepo } from '../lib/admin/repo.mjs';
import { createRoutes } from '../lib/admin/routes.mjs';
import { createHealth } from '../lib/health.mjs';
import { createStats, readHit } from '../lib/stats.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'admin-'));
const server = new BlobsServer({ directory: dir, token: 't', port: 0 });
let edgeURL, n = 0, clock, store, git, content;
before(async () => { edgeURL = `http://localhost:${(await server.start()).port}`; });
after(async () => { await server.stop(); fs.rmSync(dir, { recursive: true, force: true }); });

const post = (date, category, extra) => ({ id: `${date}-${category}`, category, title: `${category} of ${date}`, date, excerpt: 'Short text.', body: [`Full ${category} text for ${date}.`], links: category === 'thought' ? [] : [{ label: 'Source', href: 'https://who.int/a' }], ...extra });
const me = { email: 'owner@example.org', role: 'owner' };

/* A stand-in for GitHub that behaves like it: a commit whose parent is not the newest version is refused. */
function fakeGit(files) {
  const g = { sha: 'c0', versions: { c0: files }, writable: true, beforeCommit: null, commits: [] };
  g.head = async () => ({ sha: g.sha, keyExpires: null });
  g.readJSON = async (p, sha, missing) => (g.versions[sha][p] ? JSON.parse(g.versions[sha][p]) : missing);
  g.push = changed => { const sha = 'c' + Object.keys(g.versions).length; g.versions[sha] = { ...g.versions[g.sha], ...changed }; g.sha = sha; return sha; };
  g.commit = async (sha, changed, message) => {
    if (g.beforeCommit) { const f = g.beforeCommit; g.beforeCommit = null; f(); }
    if (sha !== g.sha) return null;
    g.commits.push(message); return g.push(changed);
  };
  g.posts = () => JSON.parse(g.versions[g.sha][FILES.posts]).posts;
  g.marks = () => JSON.parse(g.versions[g.sha][FILES.marks]);
  return g;
}
const feed = posts => JSON.stringify({ schemaVersion: 1, posts });
beforeEach(() => {
  store = getStore({ name: 'a' + n++, edgeURL, uncachedEdgeURL: edgeURL, token: 't', siteID: 'x', consistency: 'strong' });
  clock = Date.parse('2027-01-02T05:00:00Z');
  git = fakeGit({ [FILES.posts]: feed([post('2027-01-01', 'thought'), post('2027-01-01', 'health')]), [FILES.testimonials]: '[]' });
  content = createContent({ store, repo: git, now: () => clock++, loadLive: async () => ({ posts: git.posts(), home: '' }) });
});
const edit = async (id, extra) => { const p = (await content.view()).posts.find(x => x.id === id); return content.change(me, { kind: 'post', op: 'save', id, base: p.base, item: { ...p, ...extra } }); };

test('several changes go out in one update, and nothing else moves', async () => {
  await edit('2027-01-01-thought', { title: 'A better title' });
  await content.change(me, { kind: 'post', op: 'save', item: post('2027-01-02', 'thought') });
  await content.change(me, { kind: 'testimonial', op: 'save', item: { quote: 'Kind & wise', name: 'Ada', role: 'Mentee', permission: true } });
  assert.equal(git.commits.length, 0);
  const before = git.posts().find(p => p.category === 'health');
  assert.equal((await content.publish(me)).count, 3);
  assert.deepEqual(git.commits, ['Update site content from the dashboard (3 saved)']);
  assert.deepEqual(git.posts().map(p => p.title), ['thought of 2027-01-02', 'A better title', 'health of 2027-01-01']);
  assert.deepEqual(git.posts().find(p => p.category === 'health'), before);
  assert.equal(JSON.parse(git.versions[git.sha][FILES.testimonials])[0].name, 'Ada');
  assert.equal((await content.view()).drafts.length, 0);
  await assert.rejects(content.publish(me), /nothing to publish/);
});
test('the morning run publishing at the same moment loses nothing', async () => {
  await edit('2027-01-01-thought', { title: 'A better title' });
  git.beforeCommit = () => git.push({ [FILES.posts]: feed([post('2027-01-02', 'health'), ...git.posts()]) });
  await content.publish(me);
  assert.deepEqual(git.posts().map(p => p.id), ['2027-01-02-health', '2027-01-01-thought', '2027-01-01-health']);
  assert.equal(git.posts()[1].title, 'A better title');
});
test('a post changed elsewhere after it was edited here is not overwritten', async () => {
  await edit('2027-01-01-thought', { title: 'Mine' });
  git.push({ [FILES.posts]: feed(git.posts().map(p => (p.category === 'thought' ? { ...p, title: 'Theirs' } : p))) });
  await assert.rejects(content.publish(me), /changed on the site after you edited it/);
  assert.equal(git.posts().find(p => p.category === 'thought').title, 'Theirs');
});
test('hide keeps a private copy, show brings it back, delete does not, and undo restores', async () => {
  const original = git.posts()[1];
  await content.change(me, { kind: 'post', op: 'hide', id: '2027-01-01-health' });
  await content.publish(me);
  assert.equal(git.posts().length, 1);
  assert.deepEqual(git.marks(), { removed: ['2027-01-01-health'], edited: [] });
  let v = await content.view();
  assert.deepEqual(v.hidden[0].item, original);
  await content.change(me, { kind: 'post', op: 'save', id: '2027-01-01-health', item: v.hidden[0].item });
  await content.publish(me);
  assert.deepEqual(git.posts().find(p => p.category === 'health'), original);
  assert.deepEqual(git.marks().removed, []);
  await content.change(me, { kind: 'post', op: 'delete', id: '2027-01-01-health' });
  await content.publish(me);
  v = await content.view();
  assert.equal(v.hidden.length, 0); assert.equal(git.posts().length, 1);
  await content.undo(me, { key: v.history[0].key }); await content.publish(me);
  assert.deepEqual(git.posts().find(p => p.category === 'health'), original);
});
test('a preview never changes the site', async () => {
  content = createContent({ store, repo: git, canPublish: false, now: () => clock++ });
  await content.change(me, { kind: 'post', op: 'hide', id: '2027-01-01-health' });
  assert.deepEqual(await content.publish(me), { ok: true, test: true, count: 1 });
  assert.equal(git.commits.length, 0); assert.equal((await content.view()).drafts.length, 1);
});
test('mistakes are explained plainly, and addresses and dates stay fixed', async () => {
  const add = extra => content.change(me, { kind: 'post', op: 'save', item: post('2027-01-02', 'health', extra) });
  await assert.rejects(add({ links: [] }), /at least one source link/);
  await assert.rejects(add({ body: ['See https://x.org now'] }), /Move it to the links/);
  await assert.rejects(add({ body: ['BP <b>'] }), /less than/);
  await assert.rejects(add({ body: ['Write to me@example.org'] }), /email address/);
  await assert.rejects(add({ links: [{ label: 'A', href: 'http://x.org' }] }), /https/);
  await assert.rejects(add({ date: 'soon' }), e => e.status === 400);
  await assert.rejects(add({ title: 'health of 2027-01-01', date: '2027-01-01' }), /already a post with this title/);
  await assert.rejects(content.change(me, { kind: 'testimonial', op: 'save', item: { quote: 'x', name: 'y', role: 'z' } }), /agreed/);
  await assert.rejects(content.change(me, { kind: 'post', op: 'hide', id: '../x' }), /Unknown/);
  await edit('2027-01-01-thought', { date: '2026-01-01', category: 'health', title: 'New' });
  await content.publish(me);
  assert.deepEqual(git.posts().filter(p => p.title === 'New').map(p => [p.id, p.date, p.category]), [['2027-01-01-thought', '2027-01-01', 'thought']]);
  assert.equal((await add()).id, '2027-01-02-health');
  assert.equal((await add({ title: 'Second', body: ['Another.'] })).id, '2027-01-02-health-2');
});
test('GitHub: a commit that is no longer on top is reported, not forced', async () => {
  const calls = [];
  const repo = createRepo({ token: 'k', repo: 'o/r', fetch: async (url, init) => {
    calls.push([init.method || 'GET', url.split('/r/')[1], init.body && JSON.parse(init.body)]);
    if (init.method === 'PATCH') return Response.json({ message: 'Update is not a fast forward' }, { status: 422 });
    return Response.json({ sha: 'new', tree: { sha: 't' } });
  } });
  assert.equal(await repo.commit('old', { 'a.json': '1' }, 'm'), null);
  assert.deepEqual(calls.at(-1), ['PATCH', 'git/refs/heads/main', { sha: 'new', force: false }]);
  assert.deepEqual(calls[2][2].parents, ['old']);
});

const settings = { owners: 'Owner@example.org', editors: 'dev@example.org' };
test('only named Google accounts get in', () => {
  const g = email => ({ email, provider: 'google' });
  assert.equal(roleOf(g('owner@Example.org'), settings), 'owner');
  assert.equal(roleOf(g('dev@example.org'), settings), 'editor');
  assert.equal(roleOf(g('other@example.org'), settings), null);
  assert.equal(roleOf({ email: 'owner@example.org', provider: 'email' }, settings), null);
  assert.equal(roleOf(g('owner@example.org'), {}), null);
  assert.equal(roleOf(g(''), {}), null); assert.equal(roleOf(null, settings), null);
  assert.ok(isListed('dev@example.org', settings)); assert.ok(!isListed('', {}));
});
test('requests from elsewhere, without a sign-in or beyond a role are refused', async () => {
  const owner = { subscribers: async () => [{ email: 'a@b.org' }], remove: async () => ({}), enquiries: async () => [], enquiry: async () => ({}), count: async () => 1, waiting: async () => 2, lastMail: async () => null };
  const run = createRoutes({ content, service: { owner }, stats: createStats({ store, now: () => clock }), health: createHealth({ store, now: () => clock }), loadPosts: async () => git.posts(), now: () => clock });
  let user = me;
  const handle = createHandler({ signedIn: async () => user, run });
  const ask = async (action, { origin = 'https://d.test', type = 'application/json', method = 'POST' } = {}) => { const r = await handle(new Request('https://d.test/admin/api/' + action, { method, headers: { origin, 'content-type': type }, ...(method === 'POST' && { body: '{}' }) })); return [r.status, await r.json()]; };
  assert.equal((await ask('subscribers'))[1].list.length, 1);
  assert.equal((await ask('subscribers', { origin: 'https://evil.test' }))[0], 404);
  assert.equal((await ask('subscribers', { type: 'text/plain' }))[0], 404);
  assert.equal((await ask('subscribers', { method: 'GET' }))[0], 404);
  assert.equal((await ask('toString'))[0], 404);
  user = { email: 'dev@example.org', role: 'editor' };
  for (const a of ['subscribers', 'unsubscribe', 'enquiries', 'enquiry']) assert.equal((await ask(a))[0], 403);
  const [status, overview] = await ask('overview');
  assert.equal(status, 200); assert.equal(overview.enquiries, null); assert.equal(overview.subscribers, 1);
  user = { email: 'x@example.org', role: null }; assert.equal((await ask('content'))[0], 403);
  user = null; assert.equal((await ask('content'))[0], 401);
});

test('views: counted as totals, without bots, strangers’ pages or private links', () => {
  const o = { ua: 'Mozilla/5.0 (iPhone)', country: 'NG', ownHost: 'dremmanuelowolabi.com' };
  assert.deepEqual(readHit({ path: '/insights/', from: 'https://www.linkedin.com', post: '2027-01-01-thought' }, o), { posts: { '2027-01-01-thought': 1 }, pages: { '/insights/': 1 }, visits: { all: 1 }, from: { 'linkedin.com': 1 }, device: { phone: 1 }, country: { NG: 1 } });
  assert.deepEqual(readHit({ path: '/', from: 'https://www.dremmanuelowolabi.com' }, o), { pages: { '/': 1 } });
  assert.deepEqual(readHit({ path: '/insights/', view: false, post: '2027-01-01-thought' }, o), { posts: { '2027-01-01-thought': 1 } });
  for (const bad of [null, { path: '/x' }, { path: '/', post: '<b>' }, { path: '/', view: false }]) assert.equal(readHit(bad, o), null);
  assert.equal(readHit({ path: '/' }, { ...o, ua: 'Googlebot' }), null);
});
test('totals add up, and old days fold into months without double counting', async () => {
  const stats = createStats({ store, now: () => clock });
  const kept = 12; // one at a time: the local test store, unlike Netlify's, can't refuse two writes at once
  for (let i = 0; i < kept; i++) assert.ok(await stats.add({ visits: { all: 1 } }));
  const total = async () => (await stats.range('2026-12-01', '2027-01-31')).reduce((a, d) => a + d.visits.all, 0);
  assert.equal(await total(), kept);
  clock += 24 * 3600e3;
  await stats.add({ visits: { all: 1 } });
  await stats.compact(); await stats.compact();
  assert.equal(await total(), kept + 1);
  assert.deepEqual((await stats.range('2027-01-01', '2027-01-03')).map(d => d.day), ['2027-01-02', '2027-01-03']);
});
test('the copy of the site’s rules is current', () => {
  assert.equal(fs.readFileSync(new URL('../lib/admin/feed-rules.mjs', import.meta.url), 'utf8'), fs.readFileSync(new URL('../../scripts/insights/build.mjs', import.meta.url), 'utf8'), 'Copy scripts/insights/build.mjs to subscriptions/lib/admin/feed-rules.mjs');
});
test('the counter has an address of its own, which /api/:action would otherwise catch', async () => {
  const counter = fs.readFileSync(new URL('../netlify/functions/seen.mjs', import.meta.url), 'utf8').match(/path: '([^']+)'/)[1];
  assert.ok(!/^\/api\/[^/]+$/.test(counter));
  assert.ok(fs.readFileSync(new URL('../../js/count.js', import.meta.url), 'utf8').includes(`netlify.app${counter}"`));
});
test('the front page passes a returning Google sign-in to the dashboard, and sends everyone else to the posts', () => {
  const script = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
  const goes = hash => { let to; new Function('location', script)({ hash, replace: url => { to = url; } }); return to; };
  assert.equal(goes('#access_token=a&expires_in=1'), '/admin/#access_token=a&expires_in=1');
  assert.equal(goes('#error=access_denied'), '/admin/#error=access_denied');
  for (const hash of ['', '#subscribe']) assert.equal(goes(hash), 'https://dremmanuelowolabi.com/insights/#subscribe');
});

test('the overview compares two periods, and keeps the totals the dashboard shows', async () => {
  const stats = createStats({ store, now: () => clock }), day = (n, extra) => ({ visits: { all: n }, from: { direct: n }, ...extra });
  await store.setJSON('stats/month/2026-12', { '2026-12-20': day(5), '2026-12-27': day(8, { posts: { '2027-01-01-health': 3, '2027-01-01-thought': 1, gone: 1 }, people: { joined: 2, left: 1 } }) });
  await stats.add({ visits: { all: 4 }, posts: { '2027-01-01-health': 1 } });
  const run = createRoutes({ content, service: { owner: { count: async () => 2, waiting: async () => 0, lastMail: async () => null } }, stats, health: createHealth({ store, now: () => clock }), loadPosts: async () => git.posts(), now: () => clock });
  const o = await run('overview', { days: 7 }, me);
  assert.deepEqual([o.began, o.from, o.site], ['2026-12-20', '2026-12-27', null]);
  assert.deepEqual(o.series.map(d => [d.day, d.visits, d.posts, d.joined, d.left]), [['2026-12-27', 8, 5, 2, 1], ['2027-01-02', 4, 1, 0, 0]]);
  assert.deepEqual(o.previous.map(d => d.visits), [5]); assert.deepEqual(o.sources, { direct: 8 });
  assert.deepEqual(o.kinds, { health: 4, thought: 1 }); assert.deepEqual(o.top[0], { id: '2027-01-01-health', n: 4, title: 'health of 2027-01-01' });
  assert.equal((await run('reads', {}, me)).reads['2027-01-01-health'], 4);
  assert.deepEqual(await run('growth', {}, me), { joined: 2, left: 1 });
  await assert.rejects(run('growth', {}, { role: 'editor' }), { status: 403 });
});

test('the site check tries twice before it records an outage, and forgets old days', async () => {
  let pages = [], t = 0;
  const h = createHealth({ store, now: () => clock, timer: () => (t += 100), visit: async () => { const p = pages.shift(); if (!p) throw new Error('down'); return p; } });
  pages = ['<html></html>']; assert.deepEqual(await h.check(), { ok: true, ms: 100 });
  pages = [null, '<html></html>']; assert.equal((await h.check()).ok, true);
  pages = [null, null]; assert.equal((await h.check()).ok, false);
  const s = await h.summary();
  assert.deepEqual([s.checks, s.ok, s.ms, s.down.length, s.last.ok], [3, 2, 100, 1, false]);
  clock += 100 * 864e5; await h.tidy(); assert.equal((await h.summary()).checks, 0);
});
