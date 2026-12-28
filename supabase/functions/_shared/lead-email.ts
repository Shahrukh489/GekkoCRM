// New-lead admin emails (Resend). Runtime-neutral (Deno + Node) so it can be unit-tested.
import { phoneView, type PhoneRecord } from './phone.ts';

export interface EmailConfig {
  apiKey?: string;
  from?: string;
  to?: string;
  crmUrl?: string;
}

export interface LeadEmail extends PhoneRecord {
  kind: 'created' | 'updated';
  lead_id: string;
  name: string;
  email?: string | null;
  business_name?: string | null;
  service?: string | null;
  source?: string | null;
  message?: string | null;
}

export interface EmailContent {
  subject: string;
  html: string;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const crmBase = (crmUrl?: string) => (crmUrl || 'http://localhost:5173').replace(/\/$/, '');
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 150);

export function buildLeadEmail(lead: LeadEmail, crmUrl?: string): EmailContent {
  const title = `${lead.kind === 'created' ? 'New lead' : 'Returning lead'}: ${oneLine(lead.name) || 'Unnamed'}`;
  const phone = phoneView(lead);
  const phoneHtml = phone && (phone.href
    ? `<a href="${escapeHtml(phone.href)}" style="white-space:nowrap">${escapeHtml(phone.text)}</a>`
    : `${escapeHtml(phone.text)} (check number)`);
  const details = ([
    ['Email', lead.email], ['Phone', phoneHtml], ['Business', lead.business_name],
    ['Service', lead.service], ['Source', lead.source],
  ] as const)
    .filter(([, v]) => v)
    .map(([label, v]) => `<strong>${label}:</strong> ${label === 'Phone' ? v : escapeHtml(v!)}`)
    .join('<br/>');
  return {
    subject: title,
    html: [
      `<h2>${escapeHtml(title)}</h2>`,
      details && `<p>${details}</p>`,
      lead.message && `<p>${escapeHtml(lead.message).replace(/\n/g, '<br/>')}</p>`,
      `<p><a href="${escapeHtml(`${crmBase(crmUrl)}/leads/${lead.lead_id}`)}">Open in CRM</a></p>`,
    ].filter(Boolean).join('\n'),
  };
}

/** One summary per import, so a large CSV does not send thousands of emails. */
export function buildImportEmail(count: number, crmUrl?: string): EmailContent {
  const title = `${count} new lead${count === 1 ? '' : 's'} imported`;
  return { subject: title, html: `<h2>${title}</h2>\n<p><a href="${escapeHtml(`${crmBase(crmUrl)}/leads`)}">Open in CRM</a></p>` };
}

/** Returns false when email is not configured. Throws when Resend rejects the message. */
export async function sendAdminEmail(content: EmailContent, cfg: EmailConfig, fetchFn: typeof fetch = fetch): Promise<boolean> {
  if (!cfg.apiKey || !cfg.from || !cfg.to) return false;
  const res = await fetchFn('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: cfg.from, to: [cfg.to], subject: content.subject, html: content.html }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
  return true;
}
