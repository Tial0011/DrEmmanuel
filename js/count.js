/* Counts page views and opened posts for the site's own dashboard. No cookie, and nothing that says who
   the visitor is: only the page, the post, and the name of the site the visitor came from. */
(() => {
  if (location.hostname.replace(/^www\./, "") !== "dremmanuelowolabi.com" || navigator.webdriver || navigator.globalPrivacyControl) return;
  const send = data => { try { navigator.sendBeacon("https://emmanuel-daily-posts.netlify.app/api/seen", JSON.stringify({ path: location.pathname, ...data })); } catch { /* counting never matters to the reader */ } };
  const seen = new Set();
  const openPost = () => {
    const id = (location.hash.match(/^#post\/([\w-]+)$/) || [])[1];
    if (!id || seen.has(id)) return {};
    seen.add(id);
    return { post: id };
  };
  let from = "";
  try { from = new URL(document.referrer).origin; } catch { /* no referrer */ }
  send({ from, ...openPost() });
  addEventListener("hashchange", () => { const post = openPost(); if (post.post) send({ view: false, ...post }); });
})();
