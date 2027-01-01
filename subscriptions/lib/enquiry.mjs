/* Checks an enquiry from the homepage forms, and writes the email that passes it on. */
import { readEmail } from './schedule.mjs';

const FIELDS = {
  contact: [['name', 'Name', 120, true], ['organisation', 'Organisation', 200], ['type', 'Enquiry type', 120, true], ['message', 'Message', 4000, true]],
  speaking: [['name', 'Name', 120, true], ['organisation', 'Organisation or outlet', 200], ['event', 'Event or programme', 200], ['format', 'Format', 120, true], ['topic', 'Topic', 120, true], ['date', 'Proposed date or timeframe', 120], ['message', 'Request', 4000, true]],
};
const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
const esc = s => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

export function readEnquiry(input) {
  if (!input || !Object.hasOwn(FIELDS, input.kind)) fail('Please fill in the form.');
  if (!input.consent) fail('Please tick the consent box.');
  const form = { kind: input.kind, email: readEmail(input.email) };
  for (const [key, label, max, required] of FIELDS[input.kind]) {
    let value = typeof input[key] === 'string' ? input[key].trim() : '';
    if (key !== 'message') value = value.replace(/\s+/g, ' ');
    if (required && !value) fail(`Please fill in: ${label}.`);
    if (value.length > max) fail(`${label} is too long. Please keep it under ${max} characters.`);
    form[key] = value;
  }
  return form;
}

export function enquiryEmail(form, site) {
  const rows = [...FIELDS[form.kind].filter(([key]) => key !== 'message').map(([key, label]) => [label, form[key] || 'Not provided'])];
  rows.splice(1, 0, ['Email', form.email]);
  const note = `Sent from the ${form.kind === 'speaking' ? 'speaking and media' : 'contact'} form on ${new URL(site).host}. Reply to this email to answer ${form.name}.`;
  return {
    from: 'Website enquiries <enquiries@dremmanuelowolabi.com>',
    reply_to: form.email,
    subject: form.kind === 'speaking' ? `Speaking and media enquiry: ${form.format}, from ${form.name}` : `Website enquiry: ${form.type}, from ${form.name}`,
    html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#071a33">${rows.map(([label, value]) => `<p style="margin:0 0 6px"><strong>${label}:</strong> ${esc(value)}</p>`).join('')}<p style="margin:18px 0;white-space:pre-wrap">${esc(form.message)}</p><p style="color:#50607a;font-size:14px">${esc(note)}</p></div>`,
    text: `${rows.map(r => r.join(': ')).join('\n')}\n\n${form.message}\n\n${note}`,
  };
}
