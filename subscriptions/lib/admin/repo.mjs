/* Reads and changes the website's files on GitHub. A change is refused, never forced, when someone else got there first. */
const API = 'https://api.github.com';

export function createRepo({ token, repo, branch = 'main', fetch: request = fetch }) {
  async function call(path, { raw, ...init } = {}) {
    const res = await request(`${API}/repos/${repo}/${path}`, {
      ...init,
      headers: { Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'User-Agent': 'website-dashboard', 'X-GitHub-Api-Version': '2022-11-28', ...(token && { Authorization: `Bearer ${token}` }), ...(init.body && { 'Content-Type': 'application/json' }) },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      const { message } = await res.json().catch(() => ({}));
      throw Object.assign(new Error(`GitHub: ${message || res.status}`), { github: res.status });
    }
    return raw ? res.text() : { data: await res.json(), headers: res.headers };
  }
  const send = (path, body, method = 'POST') => call(path, { method, body: JSON.stringify(body) });

  return {
    writable: Boolean(token),
    async head() {
      const { data, headers } = await call(`git/ref/heads/${branch}`);
      return { sha: data.object.sha, keyExpires: headers.get('github-authentication-token-expiration') || null };
    },
    async readJSON(path, sha, missing) {
      try { return JSON.parse(await call(`contents/${path}?ref=${sha}`, { raw: true })); } catch (e) {
        if (e.github === 404 && missing !== undefined) return missing;
        throw e;
      }
    },
    /* files: {path: text}. Returns the new commit, or null when the branch has moved on since `sha`. */
    async commit(sha, files, message) {
      const { data: parent } = await call(`git/commits/${sha}`);
      const { data: tree } = await send('git/trees', { base_tree: parent.tree.sha, tree: Object.entries(files).map(([path, content]) => ({ path, mode: '100644', type: 'blob', content })) });
      const { data: made } = await send('git/commits', { message, tree: tree.sha, parents: [sha] });
      try { await send(`git/refs/heads/${branch}`, { sha: made.sha, force: false }, 'PATCH'); } catch (e) {
        if (e.github === 422 || e.github === 409) return null;
        throw e;
      }
      return made.sha;
    },
  };
}
