import assert from 'node:assert/strict';
import { test } from 'node:test';
import { change, csv, deadlineFrom, deadlineParts, monthGrid, pointsFrom, shiftMonth, standouts, tidyPaste, toParagraphs } from '../public/admin/text.js';

test('pasted posts: links move out, hashtags and marks go, words stay', () => {
  const r = tidyPaste('**TITLE**\n- One 120/80.\nRead [WHO](https://www.who.int/a?utm_source=chatgpt.com&b=1) first.\nApply here: https://x.org/apply.\nSee https://y.org for more\n#Health #Lagos\nC# and 5 * 3');
  assert.deepEqual(r.paragraphs, ['TITLE', 'One 120/80.', 'Read WHO first.', 'See for more', 'C# and 5 * 3']);
  assert.deepEqual(r.links, [{ label: 'WHO', href: 'https://www.who.int/a?b=1' }, { label: 'Apply here', href: 'https://x.org/apply' }, { label: 'See', href: 'https://y.org/' }]);
  assert.deepEqual(toParagraphs('a\nb\n\n c '), ['a\nb', 'c']);
});
test('deadlines are in Nigerian time and survive being opened again', () => {
  assert.deepEqual(deadlineFrom('2027-03-01', ''), { deadline: '2027-03-01T23:59:59+01:00', deadlineLabel: '1 March 2027' });
  assert.deepEqual(deadlineFrom('2027-03-01', '17:00'), { deadline: '2027-03-01T17:00:00+01:00', deadlineLabel: '1 March 2027, 5:00 PM (WAT)' });
  assert.deepEqual(deadlineParts('2027-03-01T16:00:00Z'), { date: '2027-03-01', time: '17:00' });
  assert.deepEqual(deadlineParts('2027-03-01T23:59:59+01:00'), { date: '2027-03-01', time: '' });
});
test('a downloaded list cannot run formulas', () => assert.match(csv([['=1+1', 'a"b']]), /"'=1\+1","a""b"/));

test('figures: uncounted days stay empty, quiet days are 0, and a change needs a full period before it', () => {
  const o = { today: '2027-01-14', from: '2027-01-08', days: 7, began: '2027-01-10', series: [{ day: '2027-01-11', visits: 12 }], previous: [] };
  assert.deepEqual(pointsFrom(o.series, o, 'visits').map(p => p.n), [undefined, undefined, 0, 12, 0, 0, 0]);
  assert.equal(change(o, 'visits'), null);
  assert.equal(change({ ...o, began: '2027-01-01', previous: [{ day: '2027-01-02', visits: 10 }] }, 'visits'), 20);
  const year = pointsFrom([{ day: '2027-01-14', visits: 3 }], { from: '2026-01-16', days: 364, began: '2027-01-10' }, 'visits');
  assert.deepEqual([year.length, year.at(-1).n, year[0].n], [52, 3, undefined]);
});
test('what stands out is said only with enough behind it', () => {
  const o = { today: '2027-01-14', from: '2027-01-08', days: 7, began: '2027-01-01', series: [{ day: '2027-01-11', visits: 30, joined: 3 }], previous: [{ day: '2027-01-02', visits: 20 }], kinds: { health: 15, thought: 5 }, sources: { direct: 20, 'linkedin.com': 10 } };
  const say = x => standouts(x, { kinds: { health: 'Health', thought: 'Thought' }, source: k => k });
  assert.equal(say(o).length, 5); assert.match(say(o)[0], /up 50% on the 7 days before/); assert.match(say(o)[2], /Health posts are opened most: 75%/);
  assert.deepEqual(say({ ...o, series: [{ day: '2027-01-11', visits: 2 }], kinds: {}, sources: {} }), []);
});
test('a month starts on Monday', () => {
  const g = monthGrid('2027-01'); assert.deepEqual([g.length % 7, g.indexOf('2027-01-01'), g.filter(Boolean).length], [0, 4, 31]);
  assert.equal(shiftMonth('2027-01', -1), '2026-12');
});
