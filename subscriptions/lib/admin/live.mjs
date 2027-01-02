/* Connects the dashboard to its storage, the website's files and the live site. */
import { health, loadPosts, openStore, read, service, stats } from '../live.mjs';
import { createContent } from './content.mjs';
import { createRepo } from './repo.mjs';
import { createRoutes } from './routes.mjs';

/* live: false in a preview, which can do everything except change the website. */
export const dashboard = ({ live }) => createRoutes({
  service: service(), stats: stats(), health: health(), loadPosts,
  content: createContent({
    store: openStore('dashboard'), canPublish: live,
    repo: createRepo({ token: process.env.SITE_GITHUB_TOKEN, repo: 'tial0011/dremmanuel' }),
    loadLive: async () => ({ posts: await loadPosts(), home: await read('/') }),
  }),
});
