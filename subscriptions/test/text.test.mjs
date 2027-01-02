import assert from 'node:assert/strict';
import { test } from 'node:test';
import { csv, deadlineFrom, deadlineParts, tidyPaste, toParagraphs } from '../public/admin/text.js';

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
