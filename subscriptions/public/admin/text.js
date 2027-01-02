/* Turns typed or pasted text into what the site stores, and back. No page access here, so it can be tested. */

/* Lifts web addresses out of pasted text into the links list, and drops hashtags and formatting marks. */
export function tidyPaste(text) {
  const links = [];
  const add = (href, label) => {
    try {
      const u = new URL(href.replace(/[.,;:!?)\]]+$/, ""));
      for (const k of [...u.searchParams.keys()]) if (/^utm_/.test(k)) u.searchParams.delete(k);
      const name = (label || "").trim();
      if (!links.some(l => l.href === u.href)) links.push({ label: name && !/^(https?:|www\.)/i.test(name) ? name : u.hostname.replace(/^www\./, ""), href: u.href });
    } catch { /* not an address after all */ }
  };
  const lines = text.replace(/\r\n?/g, "\n")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (m, label, href) => { add(href, label); return label; })
    .split("\n").map(line => {
      let label = "";
      const rest = line.replace(/https?:\/\/\S+/g, (href, at) => { label = line.slice(0, at).replace(/[\s:–—-]+$/, "").replace(/^[\s•*-]+/, ""); add(href, label.length <= 90 ? label : ""); return ""; });
      if (rest !== line && (!rest.trim() || rest.trim().replace(/[\s:–—-]+$/, "").replace(/^[\s•*-]+/, "") === label && label.length <= 90)) return ""; // the line was only a link
      return rest;
    })
    .map(line => line.replace(/^\s*#{1,6}\s+/, "").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/^\s*[•*-]\s+/, "").replace(/(^|\s)#[\p{L}\p{N}_]+/gu, "$1").replace(/ {2,}/g, " ").trim());
  return { paragraphs: lines.filter(Boolean), links };
}
export const toParagraphs = text => text.replace(/\r\n?/g, "\n").split(/\n[ \t]*\n/).map(p => p.trim()).filter(Boolean);

export const longDate = (date, options = { day: "numeric", month: "long", year: "numeric" }) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options }).format(new Date(date + "T00:00:00Z"));
/* Deadlines are in Nigerian time. Without an hour, the whole day counts. */
export function deadlineFrom(date, time) {
  if (!date) return {};
  const [h, m] = (time || "").split(":").map(Number);
  return { deadline: `${date}T${time ? time + ":00" : "23:59:59"}+01:00`, deadlineLabel: longDate(date) + (time ? `, ${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"} (WAT)` : "") };
}
export function deadlineParts(iso) {
  if (!iso) return { date: "", time: "" };
  const local = new Date(Date.parse(iso) + 3_600_000).toISOString();
  const time = local.slice(11, 16);
  return { date: local.slice(0, 10), time: time === "23:59" ? "" : time };
}
/* A spreadsheet must not run an address as a formula. */
const cell = v => `"${String(v).replace(/^([=+\-@\t])/, "'$1").replace(/"/g, '""')}"`;
export const csv = rows => "\uFEFF" + rows.map(r => r.map(cell).join(",")).join("\r\n") + "\r\n";

/* ---------- Figures ---------- */
export const sum = (list, key) => list.reduce((a, d) => a + (d[key] || 0), 0);
const addDays = (day, n) => new Date(Date.parse(day + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
/* One point per day, or per week over a year. A day before counting began has no value, and a quiet day has 0. */
export function pointsFrom(series, { from, days, began }, key) {
  const by = new Map(series.map(d => [d.day, d[key] || 0])), step = days > 90 ? 7 : 1, points = [];
  for (let i = 0; i < days; i += step) {
    const week = Array.from({ length: step }, (x, j) => addDays(from, i + j)).filter(d => began && d >= began);
    points.push({ day: addDays(from, i), n: week.length ? week.reduce((a, d) => a + (by.get(d) || 0), 0) : undefined });
  }
  return points;
}
/* The change against the period before, as a percentage. Null until that whole period was counted, or when it is too small to mean anything. */
export function change(o, key) {
  if (!o.began || o.began > addDays(o.from, -o.days)) return null;
  const before = sum(o.previous, key);
  return before < 5 ? null : Math.round(((sum(o.series, key) - before) / before) * 100);
}
/* Short plain sentences about the period. Each needs enough visits behind it to be worth saying. */
export function standouts(o, { kinds, source }) {
  const out = [], visits = sum(o.series, "visits"), opened = Object.values(o.kinds).reduce((a, b) => a + b, 0), c = change(o, "visits");
  const counted = o.began ? Math.round((Date.parse(o.today) - Math.max(Date.parse(o.began), Date.parse(o.from))) / 864e5) + 1 : 0;
  const period = o.days > 90 ? "year" : `${o.days} days`;
  if (c !== null && visits >= 20 && Math.abs(c) >= 5) out.push(`Visits are ${c > 0 ? "up" : "down"} ${Math.abs(c)}% on the ${period} before.`);
  const best = [...o.series].sort((a, b) => b.visits - a.visits)[0];
  if (counted >= 7 && visits >= 20) out.push(`${longDate(best.day, { weekday: "long", day: "numeric", month: "long" })} was your busiest day, with ${best.visits.toLocaleString("en-GB")} visits.`);
  const [kind, n] = Object.entries(o.kinds).sort((a, b) => b[1] - a[1])[0] || [];
  if (opened >= 20 && n / opened >= 0.4) out.push(`${kinds[kind]} posts are opened most: ${Math.round((n / opened) * 100)}% of all openings.`);
  const [from, sent] = Object.entries(o.sources).filter(([k]) => k !== "direct" && k !== "other").sort((a, b) => b[1] - a[1])[0] || [];
  if (sent >= 5) out.push(`${source(from)} sends you the most visitors: ${sent.toLocaleString("en-GB")} visits.`);
  const joined = sum(o.series, "joined"), left = sum(o.series, "left");
  if (joined >= 3) out.push(`${joined} people subscribed${left ? ` and ${left} left` : ""}.`);
  return out;
}
/* The weeks of a month, Monday first, with empty places before and after. */
export function monthGrid(month) {
  const first = new Date(month + "-01T00:00:00Z"), size = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const cells = [...Array((first.getUTCDay() + 6) % 7).fill(null), ...Array.from({ length: size }, (x, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
  while (cells.length % 7) cells.push(null);
  return cells;
}
export const shiftMonth = (month, n) => { const d = new Date(month + "-01T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
