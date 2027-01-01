/* Email sign-up. Fills every [data-subscribe] element: "new" shows the sign-up form, "quick" the
   homepage's email-only form, "manage" the
   page behind the links in the emails. The service itself is in /subscriptions. */
const API = document.documentElement.dataset.subscribeApi || "https://emmanuel-daily-posts.netlify.app/api/";
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const CATS = [["thought", "Thought"], ["health", "Health"], ["opportunity", "Opportunity"]];
const FREQS = [["daily", "Daily"], ["weekly", "Weekly"], ["biweekly", "Every 2 weeks"], ["monthly", "Monthly"]];

const el = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };
const clock = t => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
const city = tz => tz.split("/").pop().replaceAll("_", " ");
const ordinal = n => n + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
const list = a => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a.at(-1));

async function call(action, body) {
  let res, data;
  try {
    res = await fetch(API + action, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    data = await res.json();
  } catch { throw new Error("We could not reach the sign-up service. Check your connection and try again."); }
  if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}

function zones(current) {
  let all = [];
  try { all = Intl.supportedValuesOf("timeZone"); } catch { /* older browsers get the short list */ }
  return [...new Set([current, "Africa/Lagos", "Africa/Accra", "Africa/Nairobi", "Africa/Johannesburg", "Africa/Cairo", "Europe/London", "America/New_York", ...all])].sort();
}

function choices(type, name, options, picked, four) {
  return el("div", { className: "subscribe-options" + (four ? " subscribe-options--four" : "") }, ...options.map(([value, label]) =>
    el("label", { className: "subscribe-option" }, el("input", { type, name, value, checked: picked.includes(value) }), el("span", {}, label))));
}
function select(id, label, options, value) {
  const s = el("select", { id, name: id.split("-").pop() }, ...options.map(([v, text]) => el("option", { value: v }, text)));
  s.value = String(value);
  return el("div", { className: "form-row" }, el("label", { htmlFor: id }, label), s);
}

let count = 0;
/* `saved` holds the subscriber's current choices on the manage page. */
function buildForm({ saved, button, onSubmit }) {
  const id = "sub" + ++count;
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Lagos";
  const p = { cats: CATS.map(c => c[0]), freq: "daily", time: "08:00", tz: here, weekday: 1, monthday: 1, ...JSON.parse(JSON.stringify(saved || {})) };
  const times = Array.from({ length: 48 }, (_, i) => `${String(i >> 1).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);
  const weekday = select(id + "-weekday", "Day of the week", DAYS.map((d, i) => [i, d]), p.weekday);
  const monthday = select(id + "-monthday", "Day of the month", Array.from({ length: 31 }, (_, i) => [i + 1, i === 30 ? "Last day" : ordinal(i + 1)]), p.monthday);
  const summary = el("p", { className: "subscribe-summary" });
  const status = el("p", { className: "form-status" }); status.setAttribute("role", "status");
  const submit = el("button", { className: "btn btn--primary", type: "submit" }, button);
  const form = el("form", { className: "subscribe-form", noValidate: true },
    el("fieldset", {}, el("legend", {}, "What would you like?"), choices("checkbox", "cats", CATS, p.cats)),
    el("fieldset", {}, el("legend", {}, "How often?"), choices("radio", "freq", FREQS, [p.freq], true)),
    el("div", { className: "subscribe-when" }, weekday, monthday,
      select(id + "-time", "Time", times.map(t => [t, clock(t)]), p.time),
      select(id + "-tz", "Time zone", zones(p.tz).map(z => [z, z.replaceAll("_", " ")]), p.tz)));
  if (!saved) {
    const trap = el("div", { className: "form-honeypot" }, el("label", { htmlFor: id + "-company" }, "Leave this field empty"), el("input", { id: id + "-company", name: "company", tabIndex: -1, autocomplete: "off" }));
    trap.setAttribute("aria-hidden", "true");
    form.append(el("div", { className: "form-row" }, el("label", { htmlFor: id + "-email" }, "Email address"), el("input", { id: id + "-email", name: "email", type: "email", autocomplete: "email", required: true })), trap);
  }
  form.append(summary, submit, status);

  const read = () => {
    const d = new FormData(form), freq = d.get("freq");
    return { cats: d.getAll("cats"), freq, time: d.get("time"), tz: d.get("tz"), ...(/weekly/.test(freq) && { weekday: +d.get("weekday") }), ...(freq === "monthly" && { monthday: +d.get("monthday") }) };
  };
  const refresh = () => {
    const c = read();
    weekday.hidden = c.weekday === undefined;
    monthday.hidden = c.monthday === undefined;
    const when = { daily: "every day", weekly: `every ${DAYS[c.weekday]}`, biweekly: `every second ${DAYS[c.weekday]}`, monthly: c.monthday === 31 ? "on the last day of each month" : `on the ${ordinal(c.monthday)} of each month` }[c.freq];
    summary.textContent = c.cats.length ? `${list(CATS.filter(x => c.cats.includes(x[0])).map(x => x[1]))} posts, ${when} at ${clock(c.time)}, ${city(c.tz)} time.` : "Choose at least one kind of post.";
  };
  form.addEventListener("change", () => { status.textContent = ""; refresh(); });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const c = read(), email = form.elements.email;
    if (!c.cats.length) { status.textContent = "Choose at least one kind of post."; form.querySelector("[name=cats]").focus(); return; }
    if (email && !(email.value.trim() && email.checkValidity())) { status.textContent = "Enter a valid email address."; email.focus(); return; }
    submit.disabled = true; status.textContent = "One moment…";
    try { status.textContent = ""; await onSubmit(c, { email: email?.value.trim(), company: form.elements.company?.value }, status); }
    catch (e) { status.textContent = e.message; }
    submit.disabled = false;
  });
  refresh();
  return form;
}

function message(root, title, text, ...actions) {
  const h = el("h3", { tabIndex: -1 }, title);
  root.replaceChildren(el("div", { className: "subscribe-done" }, h, el("p", {}, text), ...(actions.length ? [el("div", { className: "subscribe-actions" }, ...actions)] : [])));
  if (root.dataset.touched) h.focus();
  root.dataset.touched = "1";
}

function signUp(root) {
  root.replaceChildren(
    buildForm({ button: "Send me the posts", onSubmit: async (c, { email, company }) => {
      await call("subscribe", { ...c, email, company });
      root.dataset.touched = "1";
      message(root, "Check your inbox", `We’ve sent a link to ${email}. Open it to start your posts. If it isn’t there in a few minutes, look in your spam folder.`);
    } }),
    el("p", { className: "subscribe-small" }, "Free. Your email address is used only to send the posts you choose, and you can change or stop them from any email."));
}

/* The homepage form asks only for an email address: all three posts, daily at 8 AM local time. */
function quick(root) {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Lagos";
  const email = el("input", { id: "quick-email", name: "email", type: "email", autocomplete: "email", placeholder: "you@example.com", required: true });
  const trap = el("div", { className: "form-honeypot" }, el("label", { htmlFor: "quick-company" }, "Leave this field empty"), el("input", { id: "quick-company", name: "company", tabIndex: -1, autocomplete: "off" }));
  trap.setAttribute("aria-hidden", "true");
  const submit = el("button", { className: "btn btn--primary", type: "submit" }, "Send me the posts");
  const status = el("p", { className: "form-status" }); status.setAttribute("role", "status");
  const form = el("form", { className: "quick-form", noValidate: true }, el("label", { htmlFor: "quick-email" }, "Email address"), el("div", { className: "quick-form__row" }, email, submit), trap, status);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!(email.value.trim() && email.checkValidity())) { status.textContent = "Enter a valid email address."; email.focus(); return; }
    const address = email.value.trim();
    submit.disabled = true; status.textContent = "One moment…";
    try {
      await call("subscribe", { cats: CATS.map(c => c[0]), freq: "daily", time: "08:00", tz, email: address, company: form.elements.company.value });
      root.dataset.touched = "1";
      message(root, "Check your inbox", `We’ve sent a link to ${address}. Open it to start your posts. If it isn’t there in a few minutes, look in your spam folder.`);
    } catch (e) { status.textContent = e.message; submit.disabled = false; }
  });
  root.replaceChildren(form, el("p", { className: "quick-form__note" }, `Sent daily at 8:00 AM, ${city(tz)} time. `, el("a", { href: "insights/#subscribe" }, "Choose other topics or times")));
}

const nextText = v => new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true, timeZone: v.prefs.tz }).format(new Date(v.next));
const browse = () => el("a", { className: "btn btn--primary", href: "/insights/" }, "Read the posts now");

function manage(root, v) {
  const stop = el("button", { className: "btn btn--outline", type: "button" }, "Unsubscribe");
  const note = el("p", { className: "form-status" }); note.setAttribute("role", "status");
  stop.addEventListener("click", async () => {
    stop.disabled = true;
    try { await call("unsubscribe", { token: v.token }); history.replaceState(null, "", location.pathname); message(root, "You’re unsubscribed", "Your email address and choices have been deleted. You can still read every post on the site.", browse()); }
    catch (e) { note.textContent = e.message; stop.disabled = false; }
  });
  root.replaceChildren(
    el("p", { className: "subscribe-summary" }, `${v.email}. Next email: ${nextText(v)}.`),
    buildForm({ saved: v.prefs, button: "Save changes", onSubmit: async c => {
      const saved = await call("preferences", { token: v.token, prefs: c });
      manage(root, saved);
      const s = root.querySelector(".subscribe-form .form-status"); s.textContent = `Saved. Your next email comes on ${nextText(saved)}.`;
    } }),
    el("div", { className: "subscribe-leave" }, stop, note));
}

async function managePage(root) {
  const match = location.hash.match(/^#(confirm|manage)=([\w.-]+)$/);
  if (!match) return signUp(root);
  root.replaceChildren(el("p", { className: "subscribe-summary" }, "One moment…"));
  try {
    const v = await call(match[1] === "confirm" ? "confirm" : "preferences", { token: match[2] });
    history.replaceState(null, "", "#manage=" + v.token);
    if (match[1] === "manage") return manage(root, v);
    const edit = el("button", { className: "btn btn--outline", type: "button" }, "Change my choices");
    edit.addEventListener("click", () => manage(root, v));
    message(root, "You’re subscribed", `Your first email comes on ${nextText(v)}.`, browse(), edit);
  } catch (e) {
    const again = el("button", { className: "btn btn--primary", type: "button" }, "Subscribe");
    again.addEventListener("click", () => { history.replaceState(null, "", location.pathname); signUp(root); });
    message(root, "That didn’t work", e.message, again);
  }
}

for (const root of document.querySelectorAll("[data-subscribe]")) ({ manage: managePage, quick }[root.dataset.subscribe] || signUp)(root);
if (document.querySelector("[data-subscribe=manage]")) addEventListener("hashchange", () => { if (/^#(confirm|manage)=/.test(location.hash)) location.reload(); });

/* On Insights the form is folded away. Links to #subscribe open it. */
const fold = document.querySelector("details#subscribe");
if (fold) {
  const label = fold.querySelector(".subscribe__open");
  const reveal = () => { if (location.hash === "#subscribe") { fold.open = true; fold.scrollIntoView(); } };
  fold.addEventListener("toggle", () => { label.textContent = fold.open ? "Close" : "Subscribe"; });
  addEventListener("hashchange", reveal);
  reveal();
}
