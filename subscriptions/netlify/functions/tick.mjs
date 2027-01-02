/* Every half hour: if anyone is due an email, start the delivery job. */
import { isOpen, service, stats } from '../../lib/live.mjs';

export default async () => {
  if (!isOpen()) return;
  const s = service();
  if (new Date().getUTCHours() === 1) { await s.tidy(); await stats().compact(); }
  if (!(await s.due()).length) return;
  const res = await fetch(process.env.URL + '/jobs/deliver', { method: 'POST', headers: { 'x-job-key': await s.jobKey() } });
  if (!res.ok) throw new Error('Could not start delivery: ' + res.status);
};

export const config = { schedule: '0,30 * * * *' };
