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

export function sum(series, group) {
  const out = {};
  for (const day of series) for (const [k, n] of Object.entries(day[group] || {})) out[k] = (out[k] || 0) + n;
  return out;
}
export const total = (series, group) => Object.values(sum(series, group)).reduce((a, b) => a + b, 0);
