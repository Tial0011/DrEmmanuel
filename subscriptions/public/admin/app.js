/* The dashboard's screens. Everything typed by someone else is put on the page as text, never as HTML. */
import * as identity from "./identity.js";
import { csv, deadlineFrom, deadlineParts, longDate, sum, tidyPaste, toParagraphs, total } from "./text.js";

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
const view = el("main.view", { id: "view", tabIndex: -1 }), bar = el(".bar", { hidden: true });
function frame() {
  const links = PAGES.filter(p => !p[2] || me.role === "owner").map(([id, name]) => el("a", { href: "#" + id, "data-page": id }, name));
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
async function home() {
  const [o] = await Promise.all([api("overview", { days }), load().catch(e => { if (e.quiet) throw e; say(e.message, "bad"); })]);
  const s = o.series, tile = (label, value, before, hint) => el(".tile", {}, el("p", {}, label), el("strong", {}, number.format(value)), el("span", {}, hint || (o.previous.length && before !== undefined ? `${number.format(before)} in the ${days} days before` : `in the last ${days} days`)));
  const first = s[0]?.day, missing = o.todaysPosts?.filter(p => !p.title);
  const warnings = [];
  if (o.mail?.stopped) warnings.push(/quota/.test(o.mail.stopped) ? "Emails stopped because the daily or monthly email limit was reached. Everyone left over gets theirs when it resets. Check your Resend plan." : "Emails stopped because Resend refused them. Check your Resend account.");
  const left = content?.keyExpires && Math.ceil((Date.parse(content.keyExpires.replace(" UTC", "Z").replace(" ", "T")) - Date.now()) / 864e5);
  if (left && left < 30) warnings.push(`The key that lets this dashboard publish expires in ${plural(Math.max(left, 0), "day")}. Ask Alexander for a new one.`);
  return [
    heading(o.hour < 12 ? "Good morning" : o.hour < 17 ? "Good afternoon" : "Good evening", el("p.sub", {}, longDate(o.today, { weekday: "long", day: "numeric", month: "long" }))),
    warnings.map(w => el("p.callout.warn", {}, w)),
    el("section.today", {}, el("h2", {}, "Today’s posts"),
      o.todaysPosts ? el("ul", {}, o.todaysPosts.map(p => el("li", { className: p.title ? "done" : "" }, el("span.tag." + p.category, {}, LABEL[p.category]), el("span", {}, p.title || "Not on your site yet"),
        !p.title && o.hour >= 8 && el("a", { href: `#posts/new/${p.category}` }, "Add it yourself")))) : el("p", {}, "Your site didn’t answer just now, so I can’t tell. Try again in a minute."),
      missing?.length > 0 && el("p.small", {}, o.hour < 8 ? "The morning posts usually arrive soon after 7:23 AM." : "The morning run tries again at about 1 PM and 8 PM.")),
    me.role === "owner" && o.enquiries > 0 && el("p.callout", {}, `${plural(o.enquiries, "enquiry", "enquiries")} waiting for an answer. `, el("a", { href: "#enquiries" }, "Read")),
    el(".heading", {}, el("h2", {}, "How your site is doing"), el(".segments", { role: "group", "aria-label": "Period" }, [7, 30, 90].map(n => el("button", { "aria-pressed": String(n === days), onclick: () => { days = n; route(); } }, `${n} days`)))),
    el(".tiles", {}, tile("Visits", total(s, "visits"), total(o.previous, "visits")), tile("Posts opened", total(s, "posts"), total(o.previous, "posts")),
      tile("New subscribers", sum(s, "people").joined || 0, undefined, `${plural(o.subscribers, "subscriber")} in all`), tile("Emails sent", sum(s, "mail").sent || 0, undefined, `${number.format(sum(s, "mail").failed || 0)} failed`)),
    first ? [el("section", {}, el("h3", {}, "Visits each day"), chart(o), el("p.small", {}, `${first > o.from ? `Counting began on ${longDate(first)}. ` : ""}A few visitors block counting, so the real figures are a little higher.`)),
      el(".columns", {}, ranking("Most-read posts", sum(s, "posts"), id => o.titles[id] || id, id => `${SITE}/insights/#post/${id}`), ranking("Where visitors come from", sum(s, "from"), k => (k === "direct" ? "Typed in, or from an app such as WhatsApp" : k)),
        ranking("Countries", sum(s, "country"), k => { try { return new Intl.DisplayNames("en", { type: "region" }).of(k); } catch { return k; } }), ranking("Phone or computer", sum(s, "device"), k => k[0].toUpperCase() + k.slice(1)))]
      : empty("No visits counted yet", "Figures appear here once counting is switched on and the first visitor arrives."),
    content && el("section", {}, el("h2", {}, "What was changed here"), content.history.length ? el("ul.changes", {}, content.history.map(h => el("li", {}, el("div", {}, el("strong", {}, h.changes.map(c => c.title).slice(0, 3).join(", ") + (h.changes.length > 3 ? ` and ${h.changes.length - 3} more` : "")),
      el("span", {}, `${[...new Set(h.changes.map(c => (c.isNew ? "Added" : { save: "Edited", hide: "Hidden", delete: "Deleted" }[c.op])))].join(", ")} on ${when(h.at)} by ${h.by}`)),
      el("button.link", { onclick: busy(async () => { await api("undo", { key: h.key }); await load(true); say("The earlier version is ready. Publish to put it back on your site."); }) }, "Undo")))) : el("p", {}, "Changes you publish from this dashboard are listed here, and can be undone.")),
  ].flat(Infinity).filter(Boolean);
}
function ranking(title, counts, name, href) {
  const rows = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 7), most = rows[0]?.[1];
  if (!rows.length) return null;
  return el("section", {}, el("h3", {}, title), el("ol.ranking", {}, rows.map(([k, n]) => { const fill = el("i", { "aria-hidden": "true" }); fill.style.width = (n / most) * 100 + "%"; return el("li", {}, href ? el("a", { href: href(k), target: "_blank", rel: "noopener" }, name(k)) : el("span", {}, name(k)), el("b", {}, number.format(n)), fill); })));
}
function chart(o) {
  const counted = new Map(o.series.map(d => [d.day, d.visits?.all || 0])), points = [];
  for (let t = Date.parse(o.from + "T00:00:00Z"); points.length < o.days; t += 864e5) { const day = new Date(t).toISOString().slice(0, 10); points.push([day, counted.get(day)]); }
  const top = Math.max(4, ...counted.values()), step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 1e4, 1e5].find(x => top / x <= 4), max = Math.ceil(top / step) * step;
  const readout = el("p.readout", { "aria-hidden": "true" }, "\u00a0"), show = ([day, n]) => { readout.textContent = `${longDate(day, { weekday: "short", day: "numeric", month: "short" })}: ${n === undefined ? "not counted" : plural(n, "visit")}`; };
  const bars = el(".bars", { onpointerleave: () => { readout.textContent = "\u00a0"; } }, points.map(p => { const fill = el("i"); fill.style.height = ((p[1] || 0) / max) * 100 + "%"; return el("div", { onpointerenter: () => show(p), onpointerdown: () => show(p) }, fill); }));
  const short = d => longDate(d, { day: "numeric", month: "short" });
  return el("figure.chart", {}, readout, el(".plot", {}, el(".scale", { "aria-hidden": "true" }, [max, max / 2, 0].map(n => el("span", {}, Number.isInteger(n) ? number.format(n) : ""))), bars),
    el(".dates", { "aria-hidden": "true" }, [points[0], points[Math.floor((points.length - 1) / 2)], points.at(-1)].map(p => el("span", {}, short(p[0])))),
    el("details", {}, el("summary", {}, "Show as a table"), el("table", {}, el("thead", {}, el("tr", {}, el("th", {}, "Day"), el("th", {}, "Visits"))), el("tbody", {}, points.filter(p => p[1] !== undefined).reverse().map(([d, n]) => el("tr", {}, el("td", {}, short(d)), el("td", {}, number.format(n))))))));
}

/* ---------- Posts ---------- */
const filter = { text: "", cat: "all", many: 30 };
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
  const list = el("ul.list"), more = el("button.quiet", { onclick: () => { filter.many += 30; draw(); } }, "Show more"), count = el("p.small", { role: "status" });
  const draw = () => {
    const words = filter.text.toLowerCase().split(/\s+/).filter(Boolean);
    const found = merged("post").filter(p => (filter.cat === "all" || p.category === filter.cat || (filter.cat === "hidden" && p.hidden)) && words.every(w => `${p.title} ${p.date} ${longDate(p.date)} ${p.body.join(" ")}`.toLowerCase().includes(w))).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
    count.textContent = plural(found.length, "post"); more.hidden = found.length <= filter.many;
    list.replaceChildren(...found.slice(0, filter.many).map(p => el("li", {}, el("a.row", { href: `#posts/edit/${p.id}` }, el("span.tag." + p.category, {}, LABEL[p.category]), el("strong", {}, p.shown || p.title), el("span", {}, longDate(p.date), p.state && el("em", {}, p.state))))));
    if (!found.length) list.append(el("li", {}, empty("No posts found", "Try other words, or choose All.")));
  };
  draw();
  return [heading("Posts", el("a.button.primary", { href: "#posts/new/thought" }, "Write a post")),
    el(".tools", {}, el("input", { type: "search", placeholder: "Search posts", "aria-label": "Search posts", value: filter.text, oninput: e => { filter.text = e.target.value; filter.many = 30; draw(); } }),
      el("select", { "aria-label": "Which posts", onchange: e => { filter.cat = e.target.value; filter.many = 30; draw(); } }, [["all", "All"], ...Object.entries(LABEL), ["hidden", "Hidden"]].map(([v, t]) => el("option", { value: v, selected: v === filter.cat }, t)))), count, list, more];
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
  const { list } = await api("subscribers"), rows = el("ul.list"), search = el("input", { type: "search", placeholder: "Search addresses", "aria-label": "Search addresses", oninput: () => draw() });
  const draw = () => {
    const found = list.filter(s => s.email.includes(search.value.trim().toLowerCase()));
    rows.replaceChildren(...found.slice(0, 300).map(s => el("li.person", {}, el("div", {}, el("strong", {}, s.email), el("span", {}, `${s.cats.map(c => LABEL[c]).join(", ")}, ${s.summary}. Joined ${when(s.since)}.`)),
      el("button.danger-link", { onclick: () => ask({ title: "Remove this subscriber?", body: el("p", {}, `${s.email} will get no more posts, and the address is erased. They can sign up again.`), action: "Remove", danger: true, run: async () => { await api("unsubscribe", { id: s.id }); list.splice(list.indexOf(s), 1); title.textContent = plural(list.length, "subscriber"); draw(); say("Removed."); } }) }, "Remove"))));
    if (!found.length) rows.append(el("li", {}, empty(list.length ? "No address matches" : "No subscribers yet", list.length ? "Try part of the address." : "People appear here once they confirm their email address.")));
  };
  const save = () => { const a = el("a", { href: URL.createObjectURL(new Blob([csv([["Email", "Posts", "When", "Joined"], ...list.map(s => [s.email, s.cats.map(c => LABEL[c]).join(" and "), s.summary, new Date(s.since).toISOString().slice(0, 10)])])], { type: "text/csv" })), download: "subscribers.csv" }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  const title = el("p.sub", {}, plural(list.length, "subscriber"));
  draw();
  return [heading("Subscribers", title), el(".tools", {}, search, list.length > 0 && el("button.quiet", { onclick: save }, "Download list")), rows];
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
