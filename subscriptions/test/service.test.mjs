import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { getStore } from '@netlify/blobs';
import { BlobsServer } from '@netlify/blobs/server';
import { createService } from '../lib/service.mjs';
import { nextSlot, readPrefs } from '../lib/schedule.mjs';

const iso = ms => new Date(ms).toISOString().slice(0, 16);
const at = s => Date.parse(s + ':00Z');
const slots = (prefs, start, n) => { const out = []; let t = at(start); const p = { ...prefs }; for (let i = 0; i < n; i++) { t = nextSlot(p, t); out.push(iso(t)); p.last = iso(t).slice(0, 10); } return out; };

test('slots: daily, weekly, two-weekly, monthly', () => {
  const base = { time: '08:00', tz: 'Africa/Lagos' };
  assert.deepEqual(slots({ ...base, freq: 'daily' }, '2027-01-01T07:00', 2), ['2027-01-02T07:00', '2027-01-03T07:00']);
  assert.deepEqual(slots({ ...base, freq: 'weekly', weekday: 1 }, '2027-01-01T12:00', 2), ['2027-01-04T07:00', '2027-01-11T07:00']);
  assert.deepEqual(slots({ ...base, freq: 'biweekly', weekday: 5 }, '2027-01-01T06:00', 3), ['2027-01-01T07:00', '2027-01-15T07:00', '2027-01-29T07:00']);
  assert.deepEqual(slots({ ...base, freq: 'monthly', monthday: 31 }, '2027-01-31T08:00', 3), ['2027-02-28T07:00', '2027-03-31T07:00', '2027-04-30T07:00']);
});
test('slots follow the local clock across summer time and far time zones', () => {
  assert.deepEqual(slots({ freq: 'daily', time: '08:00', tz: 'Europe/London' }, '2027-03-27T00:00', 2), ['2027-03-27T08:00', '2027-03-28T07:00']);
  assert.deepEqual(slots({ freq: 'daily', time: '02:30', tz: 'America/New_York' }, '2027-03-14T00:00', 2).map(s => s.slice(0, 10)), ['2027-03-14', '2027-03-15']);
  assert.deepEqual(slots({ freq: 'weekly', weekday: 1, time: '00:30', tz: 'Pacific/Auckland' }, '2027-01-01T00:00', 1), ['2027-01-03T11:30']);
});
test('bad choices are refused', () => {
  const good = { cats: ['health'], freq: 'daily', time: '08:00', tz: 'Africa/Lagos' };
  assert.deepEqual(readPrefs(good), good);
  for (const bad of [{ cats: [] }, { cats: ['x'] }, { freq: 'hourly' }, { freq: 'toString' }, { time: '08:10' }, { tz: 'Mars/Base' }, { freq: 'weekly' }, { freq: 'monthly', monthday: 32 }]) assert.throws(() => readPrefs({ ...good, ...bad }));
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'subs-'));
const server = new BlobsServer({ directory: dir, token: 't', port: 0 });
let edgeURL, n = 0, clock, mail, posts, store, s, refuse;
before(async () => { edgeURL = `http://localhost:${(await server.start()).port}`; });
after(async () => { await server.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
const post = (date, category, extra) => ({ id: `${date}-${category}`, date, category, title: `${category} ${date}`, excerpt: 'Short text', body: ['Full text <b>', 'WHAT TO DO?'], links: [{ label: 'Source', href: 'https://who.int/a?b=1&c=2' }], ...extra });
const three = d => ['thought', 'health', 'opportunity'].map(c => post(d, c));
beforeEach(() => {
  store = getStore({ name: 's' + n++, edgeURL, uncachedEdgeURL: edgeURL, token: 't', siteID: 'x', consistency: 'strong' });
  mail = []; posts = three('2027-01-01'); refuse = null; clock = at('2027-01-01T20:00');
  const keys = new Set();
  s = createService({ store, loadPosts: async () => posts, site: 'https://x.test', api: 'https://api.test', enquiryTo: 'owner@example.org', now: () => clock, sleep: async () => {}, log() {},
    send: async (m, key) => { if (refuse) throw refuse(m); if (keys.has(key)) throw Object.assign(new Error(), { code: 'invalid_idempotent_request', status: 409 }); keys.add(key); mail.push(m); } });
});
const want = { email: ' Ada@Example.org', cats: ['thought', 'health', 'opportunity'], freq: 'daily', time: '08:00', tz: 'Africa/Lagos' };
async function join(prefs = {}) { await s.subscribe({ ...want, ...prefs }); const v = await s.confirm(mail.pop().text.match(/#confirm=(\S+)/)[1]); return v; }
async function run(when) { clock = at(when); const before = mail.length; const tally = await s.deliver(); return { tally, mail: mail.slice(before) }; }
const ids = m => [...new Set([...m.html.matchAll(/#post\/([a-z0-9-]+)/g)].map(x => x[1]))];

test('nothing is stored or sent until the address is confirmed', async () => {
  await s.subscribe(want);
  assert.equal((await store.list({ prefix: 'sub/' })).blobs.length, 0);
  assert.equal(mail[0].to, 'ada@example.org');
  await assert.rejects(s.confirm(mail[0].text.match(/#confirm=(\S+)/)[1] + 'x'), /not valid/);
  clock += 49 * 3600e3;
  await assert.rejects(s.confirm(mail[0].text.match(/#confirm=(\S+)/)[1]), /expired/);
});
test('daily: the new day only, once, at the chosen time', async () => {
  const v = await join();
  assert.equal(v.next, '2027-01-02T07:00:00.000Z');
  posts = [...posts, ...three('2027-01-02')];
  assert.equal((await run('2027-01-02T06:30')).mail.length, 0);
  const first = await run('2027-01-02T07:00');
  assert.deepEqual(ids(first.mail[0]), ['2027-01-02-thought', '2027-01-02-health', '2027-01-02-opportunity']);
  assert.match(first.mail[0].html, /Full text &#60;b&#62;/);
  assert.match(first.mail[0].headers['List-Unsubscribe'], /^<https:\/\/api\.test\/api\/unsubscribe\?t=/);
  assert.equal((await run('2027-01-02T07:00')).mail.length, 0);
});
test('daily: waits for late posts, then catches up without repeats', async () => {
  await join({ cats: ['thought'] });
  assert.equal((await run('2027-01-02T07:00')).mail.length, 1); // 1 January's thought
  assert.deepEqual((await run('2027-01-03T07:00')).tally, { waiting: 1 });
  posts.push(...three('2027-01-02'), ...three('2027-01-03'));
  assert.deepEqual(ids((await run('2027-01-03T12:30')).mail[0]), ['2027-01-03-thought', '2027-01-02-thought']);
  assert.deepEqual((await run('2027-01-04T07:00')).tally, { waiting: 1 });
  assert.deepEqual((await run('2027-01-04T13:00')).tally, { empty: 1 });
  assert.equal((await s.due()).length, 0);
});
test('weekly, two-weekly and monthly cover their own period, without closed opportunities', async () => {
  for (const [freq, extra, when, days] of [['weekly', { weekday: 1 }, '2027-02-01T07:00', 7], ['biweekly', { weekday: 1 }, '2027-02-01T07:00', 14], ['monthly', { monthday: 1 }, '2027-02-01T07:00', 31]]) {
    clock = at('2027-01-31T09:00');
    const v = await join({ freq, ...extra, email: freq + '@example.org', cats: ['health', 'opportunity'] });
    assert.equal(v.next.slice(0, 16), when);
    posts = []; for (let d = 1; d <= 31; d++) posts.push(...three(`2027-01-${String(d).padStart(2, '0')}`)); posts.push(...three('2027-02-01'));
    posts.find(p => p.id === '2027-01-30-opportunity').deadline = '2027-01-31T23:59:59+01:00';
    posts.find(p => p.id === '2027-01-30-opportunity').deadlineLabel = '31 January';
    const got = ids((await run(when)).mail[0]);
    assert.equal(got.filter(i => i.endsWith('health')).length, days);
    assert.equal(got.filter(i => i.endsWith('opportunity')).length, days - 1);
    assert.ok(!got.some(i => i.endsWith('thought')));
  }
});
test('quota reached: everyone stays queued and is reached later', async () => {
  await join(); await join({ email: 'b@example.org' });
  refuse = () => Object.assign(new Error(), { code: 'daily_quota_exceeded', status: 429 });
  assert.equal((await run('2027-01-02T07:00')).tally.stopped, 'daily_quota_exceeded');
  refuse = null;
  assert.equal((await run('2027-01-02T07:30')).mail.length, 2);
});
test('one refused address does not hold up the others', async () => {
  await join({ email: 'a@example.org' }); await join({ email: 'b@example.org' });
  refuse = m => m.to.startsWith('a@') && Object.assign(new Error(), { code: 'validation_error', status: 422 });
  const real = refuse; let sent = 0;
  refuse = m => real(m) || (sent++, Object.assign(new Error(), { code: 'invalid_idempotent_request', status: 409 }));
  await run('2027-01-02T07:00');
  assert.equal(sent, 1); assert.equal((await s.due()).length, 0);
});
test('a run repeated after a crash does not send twice', async () => {
  await join();
  const key = 'due/2027-01-02T07:00/' + (await store.list({ prefix: 'sub/' })).blobs[0].key.slice(4);
  const record = await store.get('sub/' + key.split('/')[2]);
  await run('2027-01-02T07:00');
  await store.set('sub/' + key.split('/')[2], record); await store.set(key, '');
  assert.equal((await run('2027-01-02T07:05')).mail.length, 0);
});
test('changing choices moves the email; unsubscribing erases the record', async () => {
  const v = await join();
  await assert.rejects(s.update(v.token.slice(0, -2) + 'AA', want), /not valid/);
  const w = await s.update(v.token, { ...want, cats: ['opportunity'], time: '18:30', tz: 'America/New_York' });
  assert.equal(w.next, '2027-01-01T23:30:00.000Z');
  assert.deepEqual(ids((await run('2027-01-01T23:30')).mail[0]), ['2027-01-01-opportunity']);
  await s.unsubscribe(v.token); await s.unsubscribe(v.token);
  assert.equal((await store.list({ prefix: 'sub/' })).blobs.length, 0);
  assert.equal((await store.list({ prefix: 'due/' })).blobs.length, 0);
});
test('sign-up cannot be used to flood an inbox', async () => {
  for (let i = 0; i < 3; i++) await s.subscribe(want);
  await assert.rejects(s.subscribe(want), /three emails/);
  assert.deepEqual(await s.subscribe({ ...want, email: 'bot@example.org', company: 'x' }), { ok: true });
  assert.equal(mail.length, 3);
  clock += 24 * 3600e3; await s.tidy();
  assert.equal((await store.list({ prefix: 'confirm/' })).blobs.length, 0);
});

const ask = { kind: 'speaking', name: 'Ada\nBcc: x', email: 'Ada@Example.org', format: 'Talk or keynote', topic: 'Other', message: 'Hello <b>\nThere', consent: 'on' };
test('an enquiry goes to the owner, with replies to the sender, and waits in the dashboard for a year', async () => {
  assert.deepEqual(await s.enquiry(ask), { ok: true });
  const m = mail[0];
  assert.equal(m.to, 'owner@example.org'); assert.equal(m.reply_to, 'ada@example.org');
  assert.equal(m.subject, 'Speaking and media enquiry: Talk or keynote, from Ada Bcc: x');
  assert.match(m.html, /Hello &#60;b&#62;/); assert.match(m.text, /Event or programme: Not provided/);
  const [{ key }] = (await store.list({ prefix: 'enquiry/' })).blobs;
  assert.ok(!key.includes('ada')); assert.equal(await store.get(key), '');
  clock += 24 * 3600e3; await s.tidy();
  assert.equal((await store.list({ prefix: 'enquiry/' })).blobs.length, 0);
  const [kept] = await s.owner.enquiries();
  assert.equal(kept.message, 'Hello <b>\nThere'); assert.equal(await s.owner.waiting(), 1);
  await s.owner.enquiry(kept.key, 'done'); assert.equal(await s.owner.waiting(), 0);
  await assert.rejects(s.owner.enquiry('config/secret', 'delete'), e => e.status === 404);
  clock += 366 * 24 * 3600e3; await s.tidy();
  assert.equal((await s.owner.enquiries()).length, 0);
});
test('the owner can list and remove subscribers, and sees how emails went', async () => {
  await join({ email: 'a@example.org' }); await join({ email: 'b@example.org' });
  refuse = m => Object.assign(new Error(), m.to.startsWith('a@') ? { code: 'validation_error', status: 422 } : { code: 'invalid_idempotent_request', status: 409 });
  await run('2027-01-02T07:00');
  assert.deepEqual([(await s.owner.lastMail()).sent, (await s.owner.lastMail()).failed], [1, 1]);
  const [one] = await s.owner.subscribers();
  await s.owner.remove(one.id);
  assert.equal(await s.owner.count(), 1); assert.equal((await store.list({ prefix: 'due/' })).blobs.length, 1);
  await assert.rejects(s.owner.remove('../config/secret'), e => e.status === 404);
});
test('bad, automated and excessive enquiries are not passed on', async () => {
  for (const bad of [{ kind: 'x' }, { kind: 'toString' }, { name: ' ' }, { email: 'no' }, { consent: undefined }, { message: 'x'.repeat(4001) }, { kind: 'contact' }]) await assert.rejects(s.enquiry({ ...ask, ...bad }), e => e.status === 400);
  assert.deepEqual(await s.enquiry({ ...ask, company: 'bot' }), { ok: true });
  assert.equal(mail.length, 0);
  for (let i = 0; i < 5; i++) await s.enquiry({ ...ask, message: 'm' + i });
  await assert.rejects(s.enquiry(ask), e => e.status === 429);
  assert.equal(mail.length, 5);
});
