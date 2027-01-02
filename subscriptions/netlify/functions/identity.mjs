/* Refuses an account for anyone who is not on the dashboard's list. lib/admin/access.mjs checks again on every request. */
import { isListed } from '../../lib/admin/access.mjs';

export default {
  userValidate(event) {
    const settings = { owners: process.env.ADMIN_OWNERS, editors: process.env.ADMIN_EDITORS };
    if (event.user.appMetadata?.provider === 'email' || !isListed(event.user.email, settings)) event.deny();
  },
};
