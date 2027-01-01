/* Writes the parts of the homepage that come from data: the newest posts and the testimonials. */
import { displayTitle } from "./insights/build.mjs";

const LABELS = { thought: "Thought for the day", health: "Health", opportunity: "Opportunity" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const day = (date, weekday) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric", ...(weekday && { weekday: "long" }) }).format(new Date(`${date}T00:00:00Z`));

/* The newest post of each kind. A post older than the others shows its own date. */
export function latestPosts(posts) {
  const picked = Object.keys(LABELS)
    .map((category) => posts.filter((p) => p.category === category).reduce((a, b) => (a && a.date >= b.date ? a : b), null))
    .filter(Boolean);
  if (!picked.length) throw new Error("No posts found for the homepage");
  const newest = picked.map((p) => p.date).sort().at(-1);
  return {
    date: `<p class="today__date"><time datetime="${newest}">${day(newest, true)}</time></p>`,
    posts: picked.map((p) => `<article class="today__post today__post--${p.category}">
      <p class="today__label">${LABELS[p.category]}${p.date === newest ? "" : `, ${day(p.date)}`}</p>
      <h3><a href="insights/#post/${esc(p.id)}">${esc(displayTitle(p.title, p.body))}</a></h3>
      <p class="today__excerpt">${esc(p.excerpt)}</p>${p.deadlineLabel ? `
      <p class="today__deadline">Deadline: ${esc(p.deadlineLabel)}</p>` : ""}
    </article>`).join("\n    "),
  };
}

/* No entries, no section. Each entry needs the person's permission to be quoted. */
export function testimonials(entries) {
  if (!Array.isArray(entries)) throw new Error("testimonials.json must be a list");
  if (!entries.length) return "";
  const quotes = entries.map((t, i) => {
    for (const key of ["quote", "name", "role"]) if (typeof t[key] !== "string" || !t[key].trim()) throw new Error(`Testimonial ${i + 1}: missing ${key}`);
    if (t.permission !== true) throw new Error(`Testimonial ${i + 1}: set "permission": true once ${t.name} has agreed to be quoted`);
    return `<figure class="testimonial">
      <blockquote><p>${esc(t.quote.trim())}</p></blockquote>
      <figcaption><strong>${esc(t.name.trim())}</strong><span>${esc(t.role.trim())}</span></figcaption>
    </figure>`;
  });
  return `<section class="testimonials" id="testimonials" aria-labelledby="testimonials-title">
  <p class="section-index">KIND WORDS</p>
  <h2 id="testimonials-title">From people I’ve worked with.</h2>
  <div class="testimonials__list">
    ${quotes.join("\n    ")}
  </div>
</section>`;
}
