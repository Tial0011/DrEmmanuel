/* Works out when each subscriber's next email is due. No storage or network here. */

export const CATEGORIES = ['thought', 'health', 'opportunity'];
export const PERIOD_DAYS = { daily: 1, weekly: 7, biweekly: 14, monthly: 31 };
const DAY = 86_400_000;

export const addDays = (date, n) => new Date(Date.parse(date + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const weekdayOf = date => new Date(date + 'T00:00:00Z').getUTCDay();

function parts(ms, tz) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return Object.fromEntries(f.formatToParts(new Date(ms)).map(p => [p.type, p.value]));
}
export function localDate(ms, tz) { const p = parts(ms, tz); return `${p.year}-${p.month}-${p.day}`; }
function offset(ms, tz) {
  const p = parts(ms, tz);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}
/* A time that the clocks skip in spring lands within an hour of the time asked for. */
export function toUtc(date, time, tz) {
  const wall = Date.parse(`${date}T${time}:00Z`);
  return wall - offset(wall - offset(wall, tz), tz);
}
function monthDate(year, month, day) {
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, last))).toISOString().slice(0, 10);
}

/* First slot strictly after `after`. `prefs.last` is the local date of the previous slot. */
export function nextSlot(prefs, after) {
  const { freq, time, tz } = prefs;
  const today = localDate(after, tz);
  const ok = date => toUtc(date, time, tz) > after;
  let date = today;
  if (freq === 'daily') {
    while (!ok(date)) date = addDays(date, 1);
  } else if (freq === 'monthly') {
    const [y, m] = today.split('-').map(Number);
    for (let i = 0; i < 3; i++) { date = monthDate(y, m - 1 + i, prefs.monthday); if (ok(date)) break; }
  } else {
    const step = freq === 'biweekly' ? 14 : 7;
    if (freq === 'biweekly' && prefs.last) date = addDays(prefs.last, step);
    else while (weekdayOf(date) !== prefs.weekday) date = addDays(date, 1);
    while (!ok(date)) date = addDays(date, step);
  }
  return toUtc(date, time, tz);
}

export function readPrefs(input) {
  const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
  if (!input || typeof input !== 'object') fail('Please fill in the form.');
  const cats = CATEGORIES.filter(c => Array.isArray(input.cats) && input.cats.includes(c));
  if (!cats.length) fail('Choose at least one kind of post.');
  if (!Object.hasOwn(PERIOD_DAYS, input.freq)) fail('Choose how often you want the posts.');
  if (!/^([01]\d|2[0-3]):(00|30)$/.test(input.time)) fail('Choose a time, on the hour or half hour.');
  let tz = String(input.tz || '');
  try { if (!tz || tz.length > 60) throw 0; localDate(0, tz); } catch { fail('Choose your time zone.'); }
  const weekday = Number(input.weekday), monthday = Number(input.monthday);
  const weekly = input.freq === 'weekly' || input.freq === 'biweekly';
  if (weekly && !(Number.isInteger(weekday) && weekday >= 0 && weekday <= 6)) fail('Choose a day of the week.');
  if (input.freq === 'monthly' && !(Number.isInteger(monthday) && monthday >= 1 && monthday <= 31)) fail('Choose a day of the month.');
  return { cats, freq: input.freq, time: input.time, tz, ...(weekly && { weekday }), ...(input.freq === 'monthly' && { monthday }) };
}
export function readEmail(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@<>"(),:;\\]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(email)) {
    throw Object.assign(new Error('Enter a valid email address.'), { status: 400 });
  }
  return email;
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const clock = t => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
export function describe(p) {
  const when = { daily: 'every day', weekly: `every ${DAYS[p.weekday]}`, biweekly: `every second ${DAYS[p.weekday]}`, monthly: p.monthday === 31 ? 'on the last day of each month' : `on day ${p.monthday} of each month` }[p.freq];
  return `${when} at ${clock(p.time)} (${p.tz.replaceAll('_', ' ')} time)`;
}
