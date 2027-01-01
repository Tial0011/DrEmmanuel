import { service } from '../../lib/live.mjs';

export default async req => {
  const s = service();
  if (!(await s.isJob(req.headers.get('x-job-key') || ''))) return;
  console.log('Delivery finished', JSON.stringify(await s.deliver()));
};

export const config = { background: true, path: '/jobs/deliver' };
