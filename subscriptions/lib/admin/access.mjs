/* Who may use the dashboard. The names live in Netlify's settings, because this code is public. */
const list = value => String(value || '').split(',').map(e => e.trim().toLowerCase()).filter(Boolean);

export function roleOf(user, { owners, editors }) {
  // Only an account made through Google counts: anyone can type an address into an email sign-up.
  if (!user?.email || user.provider !== 'google') return null;
  const email = user.email.toLowerCase();
  return list(owners).includes(email) ? 'owner' : list(editors).includes(email) ? 'editor' : null;
}
export const isListed = (email, { owners, editors }) => [...list(owners), ...list(editors)].includes(String(email || '').toLowerCase());
