/* The dashboard's screens. Everything typed by someone else is put on the page as text, never as HTML. */
import * as identity from "./identity.js";
import { change, csv, deadlineFrom, deadlineParts, longDate, monthGrid, pointsFrom, shiftMonth, standouts, sum, tidyPaste, toParagraphs } from "./text.js";

const SITE = "https://dremmanuelowolabi.com";
const LABEL = { thought: "Thought", health: "Health", opportunity: "Opportunity" };
const app = document.getElementById("app"), dialog = document.getElementById("dialog"), note = document.getElementById("note");
const number = new Intl.NumberFormat("en-GB");
const when = ms => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(ms).replace(/ ([ap])m$/i, (m, x) => ` ${x.toUpperCase()}M`);
const plural = (n, one, many = one + "s") => `${number.format(n)} ${n === 1 ? one : many}`;
let me, content, days = 30, live = null;

/* el("button.primary", {onclick}, "Save") */
function el(name, props = {}, ...children) {
  const [tag, ...classes] = name.split("."), node = document.createElement(tag || "div");
  if (classes.length) node.className = classes.join(" ");
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (k in node && k !== "list" && k !== "form") node[k] = v;
    else node.setAttribute(k, v === true ? "" : v);
  }
  node.append(...children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false));
  return node;
}
/* The same for drawings. */
function svg(name, props = {}, ...children) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [k, v] of Object.entries(props)) node.setAttribute(k, v);
  node.append(...children);
  return node;
}
const ICONS = { home: "M4 11 12 4l8 7v9h-5v-6H9v6H4z", posts: "M6 3h9l4 4v14H6zM9 11h7M9 15h7", testimonials: "M4 5h16v11H12l-5 4v-4H4zM8 10h8", subscribers: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5c2.2.8 3.5 2.7 3.5 5.5", enquiries: "M3 6h18v13H3zM3 7l9 7 9-7" };
const icon = id => svg("svg", { viewBox: "0 0 24 24", "aria-hidden": "true", class: "icon" }, svg("path", { d: ICONS[id] }));
let noteTimer;
function say(text, kind = "") {
  clearTimeout(noteTimer);
  note.textContent = text; note.className = "note " + kind; note.hidden = false;
  if (kind !== "stay") noteTimer = setTimeout(() => { note.hidden = true; }, kind === "bad" ? 9000 : 5000);
}

async function api(action, body = {}, retry = true) {
  let res, data;
  try {
    res = await fetch("/admin/api/" + action, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    data = await res.json();
  } catch { throw new Error("No connection just now. Check your internet and try again."); }
  if (res.status === 401) {
    if (retry && (await identity.refreshSession().catch(() => null))) return api(action, body, false);
    signIn("Please sign in again."); throw Object.assign(new Error("Please sign in again."), { quiet: true });
  }
  if (!res.ok) throw Object.assign(new Error(data.error || "That didn’t work. Please try again."), { status: res.status });
  return data;
}
/* Runs a button's work once, showing that it is busy. */
const busy = work => async event => {
  event.preventDefault();
  const button = event.submitter || event.currentTarget;
  if (button.disabled) return;
  button.disabled = true; button.classList.add("busy");
  try { await work(event); } catch (e) { if (!e.quiet) say(e.message, "bad"); } finally { button.disabled = false; button.classList.remove("busy"); }
};

function ask({ title, body, action, danger, run }) {
  const close = () => dialog.close();
  dialog.replaceChildren(el("form", { method: "dialog", onsubmit: busy(async () => { await run(); close(); }) },
    el("h2", { id: "dialog-title" }, title), body,
    el(".actions", {}, el("button.quiet", { type: "button", onclick: close }, "Cancel"), el(danger ? "button.danger" : "button.primary", { type: "submit" }, action))));
  dialog.showModal();
}

/* ---------- Signing in ---------- */
function signIn(message) {
  document.body.classList.remove("with-bar");
  app.replaceChildren(el("main.sign-in", {},
    el("h1", {}, "Your website, in your hands"),
    el("p", {}, message || "Sign in to manage dremmanuelowolabi.com."),
    el("button.primary", { onclick: busy(async () => { try { identity.oauthLogin("google"); } catch { /* it always throws while the page is leaving */ } }) }, "Continue with Google"),
    el("p.small", {}, "Only the accounts that Dr. Owolabi has named can enter.")));
}
function refused(email) {
  app.replaceChildren(el("main.sign-in", {}, el("h1", {}, "This account can’t enter"),
    el("p", {}, `${email || "This account"} is not on the dashboard’s list. Sign out, then choose the right Google account.`),
    el("button.primary", { onclick: busy(signOut) }, "Sign out")));
}
async function signOut() { await identity.logout().catch(() => {}); signIn(); }

/* ---------- Frame ---------- */
const PAGES = [["home", "Home"], ["posts", "Posts"], ["testimonials", "Kind words"], ["subscribers", "Subscribers", true], ["enquiries", "Enquiries", true]];
const badge = el("b.badge", { hidden: true });
const view = el("main.view", { id: "view", tabIndex: -1 }), bar = el(".bar", { hidden: true });
function frame() {
  const links = PAGES.filter(p => !p[2] || me.role === "owner").map(([id, name]) => el("a", { href: "#" + id, "data-page": id }, icon(id), el("span", {}, name), id === "enquiries" && badge));
  app.replaceChildren(el("header.rail", {}, el("p.brand", {}, "Dr. Emmanuel A. Owolabi"), el("nav", { "aria-label": "Dashboard" }, links),
    el(".account", {}, el("a", { href: SITE, target: "_blank", rel: "noopener" }, "Open my site"), el("button.link", { onclick: busy(signOut), title: me.email }, "Sign out"))), view, bar);
}
const heading = (title, ...more) => el(".heading", {}, el("h1", {}, title), ...more);
const empty = (title, text) => el(".empty", {}, el("h2", {}, title), el("p", {}, text));

let turn = 0;
async function route() {
  const [page, action, ...rest] = location.hash.slice(1).split("/").map(decodeURIComponent), mine = ++turn;
  const known = PAGES.find(p => p[0] === page && (!p[2] || me.role === "owner")) ? page : "home";
  for (const a of app.querySelectorAll("nav a")) a.dataset.page === known ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  if (!action) view.replaceChildren(el("p.loading", { role: "status" }, "Loading…"));
  try {
    const nodes = await { home, posts, testimonials, subscribers, enquiries }[known](action, rest.join("/"));
    if (mine !== turn) return;
    view.replaceChildren(...[nodes].flat()); scrollTo(0, 0);
    view.focus({ preventScroll: true });
  } catch (e) {
    if (e.quiet || mine !== turn) return;
    view.replaceChildren(heading("This page didn’t load"), el("p", {}, e.message), el("button.primary", { onclick: route }, "Try again"));
  }
}
async function load(fresh) {
  if (!content || fresh) content = await api("content");
  drawBar();
  return content;
}

/* ---------- Publishing ---------- */
const DID = { save: "Save", hide: "Hide", delete: "Delete" };
const onSite = d => (d.kind === "post" ? content.posts : content.testimonials).find(x => x.id === d.id);
const describe = d => (d.op === "save" ? (onSite(d) ? "Edited" : "New") : d.op === "hide" ? "To be hidden" : "To be deleted");
function drawBar() {
  const n = content.drafts.length;
  bar.hidden = !n && !live; document.body.classList.toggle("with-bar", !bar.hidden);
  if (n) bar.replaceChildren(el("p", {}, `${plural(n, "change")} waiting. Readers don’t see ${n === 1 ? "it" : "them"} yet.`), el("button.gold", { onclick: review }, "Review and publish"));
  else if (live) bar.replaceChildren(el("p", {}, live.text));
}
function review() {
  ask({
    title: "Publish to your site",
    body: el("div", {}, !content.canPublish && el("p.callout", {}, "This is a preview, so Publish only checks your changes. Your site stays as it is."),
      el("ul.changes", {}, content.drafts.map(d => el("li", {}, el("div", {}, el("strong", {}, d.title), el("span", {}, `${d.kind === "post" ? "Post" : "Kind words"}: ${describe(d).toLowerCase()}`)),
        el("button.link", { type: "button", onclick: busy(async () => { await api("discard", { kind: d.kind, id: d.id }); await load(true); dialog.close(); route(); if (content.drafts.length) review(); }) }, "Cancel change")))),
      content.drafts.some(d => d.kind === "post" && d.op !== "delete" && d.op !== "hide") && el("p.small", {}, "New posts also go into the next emails to your subscribers. An email can’t be called back.")),
    action: content.canPublish ? "Publish now" : "Check my changes",
    run: async () => {
      const r = await api("publish");
      if (r.test) { say("All changes passed the checks. Nothing was published, because this is a preview."); return; }
      await load(true); watch(); route();
    },
  });
}
async function watch() {
  const mine = (live = { text: "Published. Your site is updating, which usually takes under a minute." });
  drawBar();
  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 6000));
    if (live !== mine) return;
    if ((await api("live").catch(() => ({}))).live) { live = null; drawBar(); say("Your changes are live."); return; }
  }
  mine.text = "Your changes are saved, but the site hasn’t updated after 3 minutes. Ask Alexander to check the site’s Netlify page."; drawBar();
}

/* ---------- Home ---------- */
const METRICS = { visits: ["Visits", "visit"], posts: ["Posts opened", "post opened", "posts opened"], joined: ["New subscribers", "new subscriber"], sent: ["Emails sent", "email sent", "emails sent"] };
const PERIODS = [[7, "7 days"], [30, "30 days"], [90, "90 days"], [364, "12 months"]];
const source = k => ({ direct: "Typed in, or from an app such as WhatsApp", "linkedin.com": "LinkedIn", "lnkd.in": "LinkedIn", "google.com": "Google", "facebook.com": "Facebook", "l.facebook.com": "Facebook", "m.facebook.com": "Facebook", "instagram.com": "Instagram", "l.instagram.com": "Instagram", "t.co": "X (Twitter)", "x.com": "X (Twitter)", "bing.com": "Bing", "chatgpt.com": "ChatGPT", "youtube.com": "YouTube", other: "Other places" })[k] || k;
const country = k => { try { return new Intl.DisplayNames("en", { type: "region" }).of(k); } catch { return k; } };
/* Adds together names that mean the same place. */
const grouped = (counts, name) => Object.entries(counts).reduce((out, [k, n]) => { const key = name(k); out[key] = (out[key] || 0) + n; return out; }, {});
let metric = "visits";

async function home() {
  const [o] = await Promise.all([api("overview", { days }), load().catch(e => { if (e.quiet) throw e; say(e.message, "bad"); })]);
  badge.textContent = o.enquiries || ""; badge.hidden = !o.enquiries;
  if (o.enquiries) badge.append(el("span.unseen", {}, " waiting"));
  const warnings = [];
  if (o.mail?.stopped) warnings.push(/quota/.test(o.mail.stopped) ? "Emails stopped because the daily or monthly email limit was reached. Everyone left over gets theirs when it resets. Check your Resend plan." : "Emails stopped because Resend refused them. Check your Resend account.");
  if (o.site && !o.site.last.ok) warnings.push(`Your website didn’t answer when it was checked at ${when(o.site.last.at)}. Open it to see if it is back. If it isn’t, tell Alexander.`);
  const left = content?.keyExpires && Math.ceil((Date.parse(content.keyExpires.replace(" UTC", "Z").replace(" ", "T")) - Date.now()) / 864e5);
  if (left && left < 30) warnings.push(`The key that lets this dashboard publish expires in ${plural(Math.max(left, 0), "day")}. Ask Alexander for a new one.`);

  const figures = el(".figures");
  const drawFigures = () => figures.replaceChildren(
    el(".tiles", { role: "group", "aria-label": "Choose what the chart shows" }, Object.entries(METRICS).map(([key, [label]]) => {
      const c = change(o, key), hint = key === "joined" ? `${plural(o.subscribers, "subscriber")} in all` : key === "sent" && sum(o.series, "failed") ? `${number.format(sum(o.series, "failed"))} not delivered` : "";
      return el("button.tile", { type: "button", "aria-pressed": String(key === metric), onclick: () => { metric = key; drawFigures(); figures.querySelector("[aria-pressed=true]").focus({ preventScroll: true }); } },
        el("span.label", {}, label), el("strong", {}, number.format(sum(o.series, key))), spark(pointsFrom(o.series, o, key)),
        el("span.hint", {}, c !== null && el("b", { className: c > 0 ? "up" : c < 0 ? "down" : "" }, c > 0 ? `▲ ${c}%` : c < 0 ? `▼ ${-c}%` : "No change"), hint));
    })), lineChart(o, metric));
  drawFigures();

  const notes = standouts(o, { kinds: LABEL, source });
  const ready = o.todaysPosts?.filter(p => p.title).length;
  return [
    heading(o.hour < 12 ? "Good morning" : o.hour < 17 ? "Good afternoon" : "Good evening", el("p.sub", {}, longDate(o.today, { weekday: "long", day: "numeric", month: "long" }))),
    warnings.map(w => el("p.callout.warn", {}, w)),
    me.role === "owner" && o.enquiries > 0 && el("p.callout", {}, `${plural(o.enquiries, "enquiry", "enquiries")} waiting for an answer. `, el("a", { href: "#enquiries" }, "Read")),
    el(".pairing", {}, el("section.panel.today", {}, el("header", {}, el("h2", {}, "Today’s posts"), o.todaysPosts && el("span", {}, `${ready} of 3 on your site`)),
      o.todaysPosts ? el("ul", {}, o.todaysPosts.map(p => el("li", { className: p.title ? "done" : "" }, el("span.tag." + p.category, {}, LABEL[p.category]), el("span", {}, p.title || "Not on your site yet"),
        !p.title && o.hour >= 8 && el("a", { href: `#posts/new/${p.category}` }, "Add it yourself")))) : el("p", {}, "Your site didn’t answer just now, so I can’t tell. Try again in a minute."),
      ready < 3 && el("p.small", {}, o.hour < 8 ? "The morning posts usually arrive soon after 7:23 AM." : "The morning run tries again at about 1 PM and 8 PM.")), siteCheck(o)),
    el(".heading", {}, el("h2", {}, "How your site is doing"), el(".segments", { role: "group", "aria-label": "Period" }, PERIODS.map(([n, name]) => el("button", { "aria-pressed": String(n === days), onclick: () => { days = n; route(); } }, name)))),
    el("section.panel.flush", {}, figures),
    o.began ? [el("section.panel", {}, el("h3", {}, "What stands out"), notes.length ? el("ul.notes", {}, notes.map(n => el("li", {}, n))) : el("p.small", {}, `Too early to say. Counting began on ${longDate(o.began)}, and patterns show after a week or so.`)),
      el(".columns", {}, ranking("Most-opened posts", o.top.map(p => [p.title, p.n, `${SITE}/insights/#post/${p.id}`])), ranking("Kinds of post opened", Object.entries(grouped(o.kinds, k => LABEL[k]))),
        ranking("Where visitors come from", Object.entries(grouped(o.sources, source))), ranking("Countries", Object.entries(grouped(o.country, country))), ranking("Phone or computer", Object.entries(grouped(o.device, k => k[0].toUpperCase() + k.slice(1))))),
      el("p.small", {}, `${o.began > o.from ? `Counting began on ${longDate(o.began)}. ` : ""}A few visitors block counting, so the real figures are a little higher.`)]
      : empty("No visits counted yet", "Figures appear here when the next visitor arrives."),
    content && el("section.panel", {}, el("h2", {}, "What was changed here"), content.history.length ? el("ul.changes", {}, content.history.map(h => el("li", {}, el("div", {}, el("strong", {}, h.changes.map(c => c.title).slice(0, 3).join(", ") + (h.changes.length > 3 ? ` and ${h.changes.length - 3} more` : "")),
      el("span", {}, `${[...new Set(h.changes.map(c => (c.isNew ? "Added" : { save: "Edited", hide: "Hidden", delete: "Deleted" }[c.op])))].join(", ")} on ${when(h.at)} by ${h.by}`)),
      el("button.link", { onclick: busy(async () => { await api("undo", { key: h.key }); await load(true); say("The earlier version is ready. Publish to put it back on your site."); }) }, "Undo")))) : el("p.small", {}, "Changes you publish from this dashboard are listed here, and can be undone.")),
  ].flat(Infinity).filter(Boolean);
}
function siteCheck({ site }) {
  if (!site) return el("section.panel.check-site", {}, el("header", {}, el("h2", {}, "Your website")), el("p", {}, "The first check runs within half an hour."));
  const { last } = site, fact = (name, value) => [el("dt", {}, name), el("dd", {}, value)];
  return el("section.panel.check-site", {}, el("header", {}, el("h2", {}, "Your website"), el("span.state" + (last.ok ? "" : ".bad"), {}, last.ok ? "✓ Online" : "! Not answering")),
    el("dl", {}, fact("Last checked", when(last.at)), site.ms !== null && fact("Usually answers in", `${(site.ms / 1000).toFixed(1)} seconds`),
      site.checks > 0 && fact("Checks passed", `${number.format(site.ok)} of ${number.format(site.checks)}`), site.down.length > 0 && fact("Last problem", when(site.down[0]))),
    el("p.small", {}, `Checked every 30 minutes. Figures cover up to 30 days${site.since ? `, from ${longDate(site.since, { day: "numeric", month: "long" })}` : ""}.`));
}
function ranking(title, entries, all = entries.reduce((a, r) => a + r[1], 0)) {
  const rows = entries.sort((a, b) => b[1] - a[1]).slice(0, 7), most = rows[0]?.[1];
  if (!rows.length) return null;
  return el("section.panel", {}, el("h3", {}, title), el("ol.ranking", {}, rows.map(([name, n, href]) => { const fill = el("i", { "aria-hidden": "true" }); fill.style.width = (n / most) * 100 + "%"; return el("li", {}, href ? el("a", { href, target: "_blank", rel: "noopener" }, name) : el("span", {}, name), el("b", {}, number.format(n), !href && el("small", {}, `${Math.round((n / all) * 100)}%`)), fill); })));
}
/* A line through the points, broken where nothing was counted. x and y run from 0 to 100. */
function linePath(points, max) {
  let d = "", open = false;
  points.forEach((p, i) => { if (p.n === undefined) { open = false; return; } d += `${open ? "L" : "M"}${(i / (points.length - 1)) * 100} ${100 - (p.n / max) * 100}`; open = true; });
  return d;
}
function spark(points) {
  const max = Math.max(1, ...points.map(p => p.n || 0));
  return svg("svg", { viewBox: "0 -4 100 108", preserveAspectRatio: "none", class: "spark", "aria-hidden": "true" }, svg("path", { d: linePath(points, max) }));
}
function lineChart(o, key) {
  const [label, one, many] = METRICS[key], now = pointsFrom(o.series, o, key), start = new Date(Date.parse(o.from + "T00:00:00Z") - o.days * 864e5).toISOString().slice(0, 10), before = pointsFrom(o.previous, { ...o, from: start }, key);
  const weekly = o.days > 90, compare = before.some(p => p.n !== undefined), top = Math.max(4, ...[...now, ...before].map(p => p.n || 0));
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 1e4, 1e5].find(x => top / x <= 4) || 1e6, max = Math.ceil(top / step) * step;
  const name = d => (weekly ? "Week from " : "") + longDate(d, { ...(!weekly && { weekday: "short" }), day: "numeric", month: "short" }), count = n => (n === undefined ? "not counted" : plural(n, one, many));
  const last = now.findLastIndex(p => p.n !== undefined), readout = el("p.readout"), cross = el("i.cross", { hidden: true }), dot = el("i.dot");
  const place = i => { const x = (i / (now.length - 1)) * 100 + "%"; cross.style.left = dot.style.left = x; dot.hidden = now[i].n === undefined; dot.style.top = 100 - ((now[i].n || 0) / max) * 100 + "%"; };
  const show = i => { place(i); readout.replaceChildren(el("strong", {}, `${name(now[i].day)}: ${count(now[i].n)}${i === now.length - 1 ? " so far" : ""}`), compare && before[i].n !== undefined ? ` (${name(before[i].day)}: ${number.format(before[i].n)})` : ""); };
  const rest = () => { cross.hidden = true; if (last >= 0) show(last); else { dot.hidden = true; readout.textContent = "Nothing counted yet"; } };
  const follow = e => { const box = plot.getBoundingClientRect(); cross.hidden = false; show(Math.max(0, Math.min(now.length - 1, Math.round(((e.clientX - box.left) / box.width) * (now.length - 1))))); };
  const line = linePath(now, max), firstAt = now.findIndex(p => p.n !== undefined);
  const plot = el(".plot-area", { onpointermove: follow, onpointerdown: follow, onpointerleave: rest }, svg("svg", { viewBox: "0 0 100 100", preserveAspectRatio: "none", "aria-hidden": "true" },
    ...Array.from({ length: max / step + 1 }, (x, i) => svg("path", { class: "grid", d: `M0 ${100 - ((i * step) / max) * 100}H100` })),
    ...(line ? [svg("path", { class: "area", d: `${line}L${(last / (now.length - 1)) * 100} 100L${(firstAt / (now.length - 1)) * 100} 100Z` })] : []), svg("path", { class: "before", d: linePath(before, max) }), svg("path", { class: "now", d: line })), cross, dot);
  rest();
  const short = d => longDate(d, { day: "numeric", month: "short" }), ends = [0, Math.floor((now.length - 1) / 2), now.length - 1];
  return el("figure.chart", { "aria-label": `${label}, ${weekly ? "by week" : "by day"}` }, el("figcaption", {}, readout, compare && el("p.legend", {}, el("span.key.now", {}, "This period"), el("span.key.before", {}, "The period before"))),
    el(".plot", {}, el(".scale", { "aria-hidden": "true" }, Array.from({ length: max / step + 1 }, (x, i) => el("span", {}, number.format(max - i * step)))), plot), el(".dates", { "aria-hidden": "true" }, ends.map(i => el("span", {}, short(now[i].day)))),
    el("details", {}, el("summary", {}, "Show as a table"), el("table", {}, el("thead", {}, el("tr", {}, el("th", {}, weekly ? "Week from" : "Day"), el("th", {}, label))), el("tbody", {}, now.filter(p => p.n !== undefined).reverse().map(p => el("tr", {}, el("td", {}, short(p.day)), el("td", {}, number.format(p.n))))))));
}

/* ---------- Posts ---------- */
const filter = { text: "", cat: "all", many: 30, sort: "new", calendar: false, month: "" };
const merged = kind => {
  const list = new Map((kind === "post" ? content.posts : content.testimonials).map(x => [x.id, { ...x, state: "" }]));
  for (const h of content.hidden) if (h.kind === kind && !list.has(h.item.id)) list.set(h.item.id, { ...h.item, state: "Hidden", hidden: true });
  for (const d of content.drafts) if (d.kind === kind) { const old = list.get(d.id); list.set(d.id, { ...old, ...d.item, shown: d.item?.title || old?.shown, base: old?.base, state: old?.hidden && d.op === "save" ? "To be shown again" : describe(d), draft: d.op }); }
  return [...list.values()];
};
async function posts(action, id) {
  await load(!action);
  if (action === "new") return postForm({ category: LABEL[id] ? id : "thought", date: content.today, links: [], body: [] }, true);
  if (action === "edit") { const p = merged("post").find(x => x.id === id); return p ? postForm(p) : [heading("That post isn’t here any more"), el("a", { href: "#posts" }, "See all posts")]; }
  const { reads } = await api("reads").catch(e => { if (e.quiet) throw e; return { reads: {} }; });
  const list = el("ul.list"), more = el("button.quiet", { onclick: () => { filter.many += 30; draw(); } }, "Show more"), count = el("p.small", { role: "status" });
  const draw = () => {
    const day = /^\d+ [a-z]+ \d{4}$/i.test(filter.text.trim()) && filter.text.trim().toLowerCase(); // a whole date means that day only
    const words = filter.text.toLowerCase().split(/\s+/).filter(Boolean);
    const found = merged("post").filter(p => (filter.cat === "all" || p.category === filter.cat || (filter.cat === "hidden" && p.hidden)) && (day ? longDate(p.date).toLowerCase() === day : words.every(w => `${p.title} ${p.date} ${longDate(p.date)} ${p.body.join(" ")}`.toLowerCase().includes(w)))).sort((a, b) => (filter.sort === "read" && (reads[b.id] || 0) - (reads[a.id] || 0)) || b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
    count.textContent = plural(found.length, "post"); more.hidden = found.length <= filter.many;
    list.replaceChildren(...found.slice(0, filter.many).map(p => el("li", {}, el("a.row", { href: `#posts/edit/${p.id}` }, el("span.tag." + p.category, {}, LABEL[p.category]), el("strong", {}, p.shown || p.title), el("span", {}, longDate(p.date), reads[p.id] > 0 && el("small", {}, `Opened ${plural(reads[p.id], "time")}`), p.state && el("em", {}, p.state))))));
    if (!found.length) list.append(el("li", {}, empty("No posts found", "Try other words, or choose All.")));
  };
  draw();
  const calendar = el(".calendar"), search = el("input", { type: "search", placeholder: "Search posts", "aria-label": "Search posts", value: filter.text, oninput: e => { filter.text = e.target.value; filter.many = 30; draw(); } });
  const drawCalendar = () => {
    filter.month ||= content.today.slice(0, 7);
    const all = merged("post").filter(p => !p.hidden), first = all.reduce((a, p) => (p.date < a ? p.date : a), content.today).slice(0, 7), newest = all.reduce((a, p) => (p.date > a ? p.date : a), content.today).slice(0, 7);
    const move = (n, name, off) => el("button.quiet", { type: "button", disabled: off, onclick: () => { filter.month = shiftMonth(filter.month, n); drawCalendar(); } }, name);
    calendar.replaceChildren(el("header", {}, move(-1, "Earlier", filter.month <= first), el("h2", { role: "status" }, longDate(filter.month + "-01", { month: "long", year: "numeric" })), move(1, "Later", filter.month >= newest)),
      el(".month", {}, ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(d => el("span.weekday", { "aria-hidden": "true" }, d)), monthGrid(filter.month).map(day => {
        if (!day) return el("span.blank");
        const here = all.filter(p => p.date === day), has = Object.keys(LABEL).filter(c => here.some(p => p.category === c)), gone = Object.keys(LABEL).filter(c => !has.includes(c));
        const text = `${longDate(day)}: ${here.length ? plural(here.length, "post") : "no posts"}${here.length && gone.length ? `, missing ${gone.map(c => LABEL[c].toLowerCase()).join(" and ")}` : ""}`;
        return el("button" + (day === content.today ? ".now" : ""), { type: "button", "aria-label": text, title: text, disabled: !here.length, onclick: () => { filter.calendar = false; filter.text = search.value = longDate(day); filter.cat = kinds.value = "all"; filter.many = 30; draw(); swap(); search.focus(); } }, el("span", {}, String(Number(day.slice(8)))), el(".marks", {}, has.map(c => el("i." + c))));
      })), el("p.legend", {}, Object.entries(LABEL).map(([c, name]) => el("span.key." + c, {}, name))), el("p.small", {}, "Choose a day to see its posts."));
  };
  const kinds = el("select", { "aria-label": "Which posts", onchange: e => { filter.cat = e.target.value; filter.many = 30; draw(); } }, [["all", "All"], ...Object.entries(LABEL), ["hidden", "Hidden"]].map(([v, t]) => el("option", { value: v, selected: v === filter.cat }, t)));
  const listView = el(".stack", {}, el(".tools", {}, search, kinds,
    el("select", { "aria-label": "Order", onchange: e => { filter.sort = e.target.value; filter.many = 30; draw(); } }, [["new", "Newest first"], ["read", "Most opened"]].map(([v, t]) => el("option", { value: v, selected: v === filter.sort }, t)))),
    count, list, more);
  const swap = () => { listView.hidden = filter.calendar; calendar.hidden = !filter.calendar; if (filter.calendar) drawCalendar(); for (const b of views.children) b.setAttribute("aria-pressed", String((b.textContent === "Calendar") === filter.calendar)); };
  const views = el(".segments", { role: "group", "aria-label": "View" }, ["List", "Calendar"].map(name => el("button", { type: "button", onclick: () => { filter.calendar = name === "Calendar"; swap(); } }, name)));
  swap();
  return [heading("Posts", el("a.button.primary", { href: "#posts/new/thought" }, "Write a post")),
    views, listView, calendar];
}
const field = (label, input, hint) => { const id = "f" + Math.random().toString(36).slice(2, 8); input.id = id; if (hint) input.setAttribute("aria-describedby", id + "h"); return el(".field", {}, el("label", { htmlFor: id }, label), input, hint && el("p.small", { id: id + "h" }, hint)); };

function postForm(post, isNew) {
  const memory = "post:" + (isNew ? "new" : post.id);
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(memory)); } catch { /* nothing kept */ }
  const fixed = !isNew && (content.posts.some(p => p.id === post.id) || post.hidden), start = deadlineParts(post.deadline);
  const p = { title: post.title || "", text: post.body.join("\n\n"), excerpt: post.excerpt || "", date: post.date, category: post.category, links: post.links, day: start.date, time: start.time, label: post.deadlineLabel || "", ...saved };
  const title = el("input", { value: p.title, required: true, maxLength: 220, autocomplete: "off" }), text = el("textarea.long", { value: p.text, required: true }), excerpt = el("textarea", { value: p.excerpt, maxLength: 420, rows: 2 });
  const date = el("input", { type: "date", value: p.date, required: true, disabled: fixed }), links = el(".links"), due = el("fieldset", {}, el("legend", {}, "Closing date"));
  const cats = el(".segments", { role: "group", "aria-label": "Kind of post" }, Object.entries(LABEL).map(([v, t]) => el("button", { type: "button", "aria-pressed": String(v === p.category), disabled: fixed, onclick: () => { p.category = v; for (const b of cats.children) b.setAttribute("aria-pressed", String(b.textContent === t)); due.hidden = v !== "opportunity"; keep(); } }, t)));
  const day = el("input", { type: "date", value: p.day }), time = el("input", { type: "time", value: p.time }), label = el("input", { value: p.label, maxLength: 200 });
  const relabel = () => { label.value = deadlineFrom(day.value, time.value).deadlineLabel || ""; };
  day.addEventListener("change", relabel); time.addEventListener("change", relabel);
  due.append(el(".pair", {}, field("Last day", day), field("Time, if stated", time, "Nigerian time")), field("As readers see it", label, "Leave the date and this empty if the closing date isn’t confirmed."));
  due.hidden = p.category !== "opportunity";
  const addLink = (l = { label: "", href: "" }) => { const row = el(".link-row", {}, el("input", { value: l.label, placeholder: "Name, such as WHO", "aria-label": "Link name" }), el("input", { value: l.href, type: "url", inputMode: "url", placeholder: "https://", "aria-label": "Web address" }), el("button.link", { type: "button", onclick: () => { row.remove(); keep(); } }, "Remove")); links.append(row); };
  p.links.forEach(l => addLink(l));
  const readLinks = () => [...links.children].map(r => ({ label: r.children[0].value.trim(), href: r.children[1].value.trim() })).filter(l => l.label || l.href);
  const keep = () => { try { localStorage.setItem(memory, JSON.stringify({ title: title.value, text: text.value, excerpt: excerpt.value, date: date.value, category: p.category, links: readLinks(), day: day.value, time: time.value, label: label.value })); } catch { /* the form still works */ } };
  const forget = () => localStorage.removeItem(memory);
  text.addEventListener("paste", e => {
    const pasted = e.clipboardData.getData("text/plain");
    if (!/\n|https?:/.test(pasted)) return;
    e.preventDefault();
    const { paragraphs, links: found } = tidyPaste(pasted);
    if (!title.value && !text.value && paragraphs.length > 1 && paragraphs[0].length <= 160) title.value = paragraphs.shift();
    text.setRangeText(paragraphs.join("\n\n"), text.selectionStart, text.selectionEnd, "end");
    const have = new Set(readLinks().map(l => l.href)); found.filter(l => !have.has(l.href)).forEach(addLink); keep();
    if (found.length) say(`${plural(found.length, "link")} moved to the links list below. Check ${found.length === 1 ? "its name" : "their names"}.`);
  });
  const done = async message => { forget(); await load(true); location.hash = "#posts"; say(message); };
  const act = (op, text) => busy(async () => { await api("change", { kind: "post", op, id: post.id }); await done(text); });
  return [el("a.back", { href: "#posts", onclick: forget }, "All posts"), heading(isNew ? "Write a post" : "Edit post", post.state && el("p.sub", {}, post.state)),
    saved && el("p.callout", {}, "This is the unsaved text from last time. ", el("button.link", { onclick: () => { forget(); route(); } }, "Start again")),
    el("form.editor", { oninput: keep, onsubmit: busy(async () => {
      const due = p.category === "opportunity" ? { ...deadlineFrom(day.value, time.value), deadlineLabel: label.value.trim() } : {};
      if (due.deadline && day.value === start.date && time.value === start.time) due.deadline = post.deadline;
      const r = await api("change", { kind: "post", op: "save", ...(!isNew && { id: post.id, base: post.base }), item: { title: title.value, body: toParagraphs(text.value), excerpt: excerpt.value, date: date.value, category: p.category, links: readLinks(), ...due } });
      await done(r.unchanged ? "Nothing was different, so there is nothing to publish." : "Saved. Publish when you’re ready.");
    }) }, field("Kind", cats), field("Date", date, fixed ? "The kind and date stay the same once a post has been on your site." : ""), field("Title", title),
      field("Post", text, "Leave an empty line between paragraphs. You can paste a whole post here: web addresses move to the links below."), due,
      el("fieldset", {}, el("legend", {}, "Sources and links"), links, el("button.quiet", { type: "button", onclick: () => { addLink(); links.lastChild.firstChild.focus(); } }, "Add a link")),
      field("Short summary", excerpt, "Shown in lists. Leave it empty to use the first sentence."),
      el(".actions", {}, el("button.primary", { type: "submit" }, post.hidden ? "Save and show again" : "Save"),
        !isNew && !post.hidden && !post.draft && el("button.quiet", { type: "button", onclick: act("hide", "It will be hidden when you publish.") }, "Hide from site"),
        !isNew && el("button.danger-link", { type: "button", onclick: () => ask({ title: "Delete this post?", body: el("p", {}, post.hidden ? "This removes your hidden copy for good." : "It leaves your site when you publish. You can undo it from Home afterwards."), action: "Delete", danger: true, run: async () => { await api("change", { kind: "post", op: "delete", id: post.id }); await done(post.hidden ? "Deleted." : "It will be deleted when you publish."); } }) }, "Delete")))].filter(Boolean);
}

/* ---------- Kind words ---------- */
async function testimonials(action, id) {
  await load(!action);
  if (action) {
    const t = action === "new" ? {} : merged("testimonial").find(x => x.id === id);
    if (!t) return [heading("That entry isn’t here any more"), el("a", { href: "#testimonials" }, "See all")];
    const quote = el("textarea", { value: t.quote || "", required: true, rows: 5, maxLength: 1200 }), name = el("input", { value: t.name || "", required: true, maxLength: 120 }), role = el("input", { value: t.role || "", required: true, maxLength: 200 }), permission = el("input", { type: "checkbox", checked: t.permission === true });
    const done = async m => { await load(true); location.hash = "#testimonials"; say(m); };
    const act = (op, m) => busy(async () => { await api("change", { kind: "testimonial", op, id: t.id }); await done(m); });
    return [el("a.back", { href: "#testimonials" }, "All kind words"), heading(action === "new" ? "Add kind words" : "Edit kind words"),
      el("form.editor", { onsubmit: busy(async () => { await api("change", { kind: "testimonial", op: "save", id: t.id, base: t.base, item: { quote: quote.value, name: name.value, role: role.value, permission: permission.checked } }); await done("Saved. Publish when you’re ready."); }) },
        field("Their words", quote, "Copy them exactly."), field("Name", name), field("Who they are", role, "Such as “Medical student, Babcock University”."), el("label.check", {}, permission, "This person has agreed to be quoted on my site"),
        el(".actions", {}, el("button.primary", { type: "submit" }, t.hidden ? "Save and show again" : "Save"), t.id && !t.hidden && !t.draft && el("button.quiet", { type: "button", onclick: act("hide", "It will be hidden when you publish.") }, "Hide from site"), t.id && el("button.danger-link", { type: "button", onclick: act("delete", "Removed. If it was on your site, publish to take it off.") }, "Delete")))];
  }
  const list = merged("testimonial");
  return [heading("Kind words", el("a.button.primary", { href: "#testimonials/new" }, "Add")), list.length ? el("ul.list", {}, list.map(t => el("li", {}, el("a.row.quote", { href: `#testimonials/edit/${t.id}` }, el("strong", {}, t.quote), el("span", {}, `${t.name}, ${t.role}`, t.state && el("em", {}, t.state))))))
    : empty("No kind words on your site yet", "Add what someone said about your work once they agree to be quoted. The section appears on your homepage with the first one.")];
}

/* ---------- Subscribers ---------- */
async function subscribers() {
  const [{ list }, growth] = await Promise.all([api("subscribers"), api("growth")]), rows = el("ul.list"), search = el("input", { type: "search", placeholder: "Search addresses", "aria-label": "Search addresses", oninput: () => draw() });
  const draw = () => {
    const found = list.filter(s => s.email.includes(search.value.trim().toLowerCase()));
    rows.replaceChildren(...found.slice(0, 300).map(s => el("li.person", {}, el("div", {}, el("strong", {}, s.email), el("span", {}, `${s.cats.map(c => LABEL[c]).join(", ")}, ${s.summary}. Joined ${when(s.since)}.`)),
      el("button.danger-link", { onclick: () => ask({ title: "Remove this subscriber?", body: el("p", {}, `${s.email} will get no more posts, and the address is erased. They can sign up again.`), action: "Remove", danger: true, run: async () => { await api("unsubscribe", { id: s.id }); list.splice(list.indexOf(s), 1); title.textContent = number.format(list.length); draw(); say("Removed."); } }) }, "Remove"))));
    if (!found.length) rows.append(el("li", {}, empty(list.length ? "No address matches" : "No subscribers yet", list.length ? "Try part of the address." : "People appear here once they confirm their email address.")));
  };
  const save = () => { const a = el("a", { href: URL.createObjectURL(new Blob([csv([["Email", "Posts", "When", "Joined"], ...list.map(s => [s.email, s.cats.map(c => LABEL[c]).join(" and "), s.summary, new Date(s.since).toISOString().slice(0, 10)])])], { type: "text/csv" })), download: "subscribers.csv" }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  const title = el("strong", {}, number.format(list.length));
  draw();
  const tally = of => Object.entries(list.flatMap(of).reduce((out, k) => { out[k] = (out[k] || 0) + 1; return out; }, {})).sort((a, b) => b[1] - a[1]);
  const often = { daily: "Every day", weekly: "Every week", biweekly: "Every two weeks", monthly: "Every month" };
  return [heading("Subscribers"), el(".counts", {}, [["In all", title], ["Joined in the last 30 days", el("strong", {}, number.format(growth.joined))], ["Left in the last 30 days", el("strong", {}, number.format(growth.left))]].map(([name, value]) => el("div", {}, el("span", {}, name), value))),
    list.length > 1 && el(".columns", {}, ranking("What they chose", tally(s => s.cats.map(c => LABEL[c])), list.length), ranking("How often", tally(s => [often[s.freq] || s.freq]))), el(".tools", {}, search, list.length > 0 && el("button.quiet", { onclick: save }, "Download list")), rows];
}

/* ---------- Enquiries ---------- */
async function enquiries() {
  const { list } = await api("enquiries"), box = el("div");
  const act = (e, action, text) => busy(async () => { await api("enquiry", { key: e.key, action }); if (action === "delete") list.splice(list.indexOf(e), 1); else e.done = action === "done"; draw(); say(text); });
  const card = e => el("article.enquiry", {}, el("header", {}, el("h3", {}, e.name), el("p.small", {}, [e.kind === "speaking" ? `Speaking and media: ${e.format}, ${e.topic}` : e.type, e.organisation, when(e.at)].filter(Boolean).join(" · "))),
    (e.event || e.date) && el("p", {}, [e.event, e.date].filter(Boolean).join(", ")), el("p.message", {}, e.message),
    el(".actions", {}, el("a.button.primary", { href: `mailto:${encodeURIComponent(e.email).replace("%40", "@")}?subject=${encodeURIComponent("Re: your enquiry to Dr. Emmanuel A. Owolabi")}` }, "Reply by email"),
      e.done ? el("button.quiet", { onclick: act(e, "open", "Back with the ones to answer.") }, "Mark as not answered") : el("button.quiet", { onclick: act(e, "done", "Marked as answered.") }, "Mark as answered"),
      el("button.danger-link", { onclick: () => ask({ title: "Delete this enquiry?", body: el("p", {}, `The copy from ${e.name} is erased here. The email in your inbox stays.`), action: "Delete", danger: true, run: () => act(e, "delete", "Deleted.")({ preventDefault() {}, currentTarget: document.createElement("button") }) }) }, "Delete")));
  const draw = () => {
    const open = list.filter(e => !e.done), done = list.filter(e => e.done);
    box.replaceChildren(...(list.length ? [open.length ? el("div", {}, open.map(card)) : empty("All answered", "New enquiries appear here and in your email."), done.length ? el("details", {}, el("summary", {}, `Answered (${done.length})`), done.map(card)) : ""] : [empty("No enquiries yet", "Messages from the contact and speaking forms appear here, and still reach your email. They are deleted after 12 months.")]));
  };
  draw();
  return [heading("Enquiries"), box];
}

/* ---------- Start ---------- */
(async () => {
  const failed = /^#(.*&)?error=/.test(location.hash);
  try { await identity.handleAuthCallback(); } catch { say("Google sign-in didn’t finish. Please try again.", "bad"); }
  if (failed) say("Google sign-in didn’t finish. Only the accounts on the dashboard’s list can enter.", "bad");
  if (failed || /token=/.test(location.hash)) history.replaceState(null, "", location.pathname);
  const user = await identity.getUser().catch(() => null);
  if (!user) return signIn();
  try { me = await api("me"); } catch (e) {
    if (e.status === 403) return refused(user.email);
    if (!e.quiet) { signIn(e.message); }
    return;
  }
  frame(); addEventListener("hashchange", route); route();
})();
