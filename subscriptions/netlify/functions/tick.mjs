/* Every half hour: check that the website answers, and if anyone is due an email, start the delivery job. */
import { health, isOpen, service, stats } from '../../lib/live.mjs';

export default async () => {
  // The check runs beside the emails and can never stop them.
  await Promise.all([emails(), health().check().catch(e => console.warn('site not checked', e.message))]);
};

async function emails() {
  if (!isOpen()) return;
  const s = service();
  if (new Date().getUTCHours() === 1) { await s.tidy(); await stats().compact(); await health().tidy(); }
  if (!(await s.due()).length) return;
  const res = await fetch(process.env.URL + '/jobs/deliver', { method: 'POST', headers: { 'x-job-key': await s.jobKey() } });
  if (!res.ok) throw new Error('Could not start delivery: ' + res.status);
}

export const config = { schedule: '0,30 * * * *' };
