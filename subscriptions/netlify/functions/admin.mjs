import { getUser } from '@netlify/identity';
import { roleOf } from '../../lib/admin/access.mjs';
import { createHandler } from '../../lib/admin/handle.mjs';
import { dashboard } from '../../lib/admin/live.mjs';

const settings = () => ({ owners: process.env.ADMIN_OWNERS, editors: process.env.ADMIN_EDITORS });

export default (req, context) => createHandler({
  async signedIn() { const user = await getUser(); return user && { email: user.email, role: roleOf(user, settings()) }; },
  run: dashboard({ live: context.deploy?.context === 'production' }),
})(req);

export const config = { path: '/admin/api/:action' };
