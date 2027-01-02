/* Connects the service to Netlify Blobs, Resend and the live posts. */
import { getStore } from '@netlify/blobs';
import { createService } from './service.mjs';
import { createHealth } from './health.mjs';
import { createStats } from './stats.mjs';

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

export const read = async path => {
  const res = await fetch(site() + path, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Could not read ${path}: ${res.status}`);
  return res.text();
};
/* The Insights page holds the posts with their titles as readers see them. The feed is the fallback. */
export async function loadPosts() {
  try {
    const data = (await read('/insights/')).match(/<script type="application\/json" id="post-data">([\s\S]*?)<\/script>/);
    const posts = JSON.parse(data[1]);
    if (Array.isArray(posts) && posts.length) return posts;
  } catch (e) { console.warn('Using posts.json instead of the Insights page:', e.message); }
  return JSON.parse(await read('/update/insights/posts.json')).posts;
}

export const isOpen = () => Boolean(env('RESEND_API_KEY'));
export const openStore = name => getStore({ name, consistency: 'strong' });
export const stats = () => createStats({ store: openStore('stats') });
export const health = () => createHealth({ store: openStore('stats'), visit: async () => {
  const res = await fetch(site() + '/', { cache: 'no-store', headers: { 'User-Agent': 'site-check-bot' }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(String(res.status));
  return res.text();
} });
/* A count that fails must never stop an email or a sign-up. */
const count = counts => stats().add(counts).catch(e => console.warn('not counted', e.message));
export const service = () => createService({ store: openStore('subscriptions'), send, loadPosts, count, site: site(), api: env('URL'), enquiryTo: env('ENQUIRY_TO') || 'abiodunowolabi2000@gmail.com' });
