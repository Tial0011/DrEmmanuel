/* Connects the service to Netlify Blobs, Resend and the live posts. */
import { getStore } from '@netlify/blobs';
import { createService } from './service.mjs';

const env = name => process.env[name];
export const site = () => env('SITE_URL') || 'https://dremmanuelowolabi.com';

async function send({ to, ...message }, key) {
  const res = await fetch((env('RESEND_URL') || 'https://api.resend.com') + '/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify({ from: env('MAIL_FROM') || 'Dr. Emmanuel Owolabi <daily@dremmanuelowolabi.com>', to: [to], ...(env('MAIL_REPLY_TO') && { reply_to: env('MAIL_REPLY_TO') }), ...message }),
    signal: AbortSignal.timeout(15_000),
  });
  if (res.ok) return;
  const error = await res.json().catch(() => ({}));
  throw Object.assign(new Error(`Resend: ${error.message || res.status}`), { code: error.name || 'mail_error', status: res.status, mail: true });
}

async function loadPosts() {
  const res = await fetch(site() + '/update/insights/posts.json', { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error('Could not read the posts: ' + res.status);
  return (await res.json()).posts;
}

export const isOpen = () => Boolean(env('RESEND_API_KEY'));
export const service = () => createService({ store: getStore({ name: 'subscriptions', consistency: 'strong' }), send, loadPosts, site: site(), api: env('URL') });
