// The automatic reply a new lead gets, asking them to schedule a call. Runtime-neutral (Deno + Node).
// Anyone can type anything into the lead forms, with anyone's email address, so only a cleaned first
// name and a parsed time are ever repeated back. Never add the message or business name here.
import { escapeHtml, type EmailContent } from './lead-email.ts';

export interface WelcomeLead {
  name?: string | null;
  /** The saved lead message. Only "Good time to talk: …" is read from it. */
  message?: string | null;
}

export interface WelcomeOptions {
  now?: Date;
  logoUrl?: string;
}

const SALES_EMAIL = 'sales@gekko-ai.com';
const PHONE = { text: '(832) 757-2651', href: 'tel:+18327572651' };
const SITE = 'https://gekko-ai.com';
const LOGO = 'https://wonderful-river-0859d2b10.3.azurestaticapps.net/gekkoai-logo.png';

/** "JORDAN lee" → "Jordan". Null when it does not look like a name. */
export function firstName(name?: string | null): string | null {
  const first = (name ?? '').trim().split(/\s+/)[0];
  if (!/^\p{L}[\p{L}\p{M}'’-]{1,19}$/u.test(first)) return null;
  return first === first.toUpperCase() || first === first.toLowerCase()
    ? first[0].toUpperCase() + first.slice(1).toLowerCase() : first;
}

/** The time asked for on a Facebook form, in words, if it is still ahead. */
export function requestedCallTime(message: string | null | undefined, now = new Date()): string | null {
  const raw = /^Good time to talk: (.+)$/m.exec(message ?? '')?.[1].trim();
  const [, wall, sign, h, m] = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?)([+-])(\d{2}):?(\d{2})$/.exec(raw ?? '') ?? [];
  if (!wall) return null;
  const at = new Date(`${wall}${sign}${h}:${m}`);
  if (Number.isNaN(at.getTime()) || at <= now) return null;
  // Facebook sends +0000 when it does not know the person's zone, so name ours instead of guessing theirs.
  const known = `${h}${m}` !== '0000';
  const words = new Intl.DateTimeFormat('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: known ? 'UTC' : 'America/Chicago',
  }).format(known ? new Date(`${wall}Z`) : at).replace(/\u202f/g, ' ');
  return `${words} ${known ? '(your time)' : 'Central Time'}`;
}

const mailto = (subject: string, body: string) =>
  `mailto:${SALES_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\n/g, '\r\n'))}`;

export function buildWelcomeEmail(lead: WelcomeLead, { now, logoUrl = LOGO }: WelcomeOptions = {}): EmailContent & { text: string } {
  const name = firstName(lead.name);
  const time = requestedCallTime(lead.message, now);
  const suggest = mailto('A time for my call', 'Hi GekkoAI,\n\nThese days and times work for me:\n\n\nBest number to reach me:\n');
  const main = time
    ? { label: 'You asked for a call on', title: time, button: 'Confirm this time', href: mailto('Confirming my call', `Hi GekkoAI,\n\n${time} works for me.\n\nBest number to reach me:\n`) }
    : { label: 'Next step', title: 'When is a good time to talk?', button: 'Send us a time', href: suggest };
  const subject = name ? `${name}, let's schedule your call` : "Let's schedule your call";
  const preview = time ? 'Confirm the time you asked for, or pick a better one.' : 'Tell us when works for you and we will set it up.';
  const intro = "Thanks for reaching out to GekkoAI. We'd love to learn about your business and show you how we can help.";
  const steps = [
    ['Tell us what you need', 'A new website, AI phone answering, or software to run your business.'],
    ['See a free demo', "We'll show you what it could look like for your business."],
    ['Get clear pricing', 'Ask anything. You decide what happens next.'],
  ];
  const why = 'You received this because this email address was used to contact GekkoAI. If that wasn\'t you, reply and we won\'t email you again.';

  const font = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#eef4f1">
<div style="display:none;max-height:0;overflow:hidden">${preview}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef4f1"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;${font};color:#1d3f49">
<tr><td style="height:6px;background:#3ed598;font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td style="padding:28px 32px 0"><a href="${SITE}"><img src="${escapeHtml(logoUrl)}" width="153" height="36" alt="GekkoAI" style="display:block;border:0;font-size:22px;font-weight:700;color:#1d3f49"></a></td></tr>
<tr><td style="padding:28px 32px 0;font-size:16px;line-height:1.6">
<p style="margin:0 0 12px;font-size:24px;line-height:1.3;font-weight:700">Hi ${escapeHtml(name ?? 'there')},</p>
<p style="margin:0">${intro}</p></td></tr>
<tr><td style="padding:24px 32px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ecfbf4;border:1px solid #bdeed8;border-radius:12px"><tr><td align="center" style="padding:24px 20px">
<p style="margin:0 0 6px;font-size:14px;color:#46666f">${main.label}</p>
<p style="margin:0 0 20px;font-size:20px;line-height:1.35;font-weight:700">${escapeHtml(main.title)}</p>
<a href="${escapeHtml(main.href)}" style="display:inline-block;background:#1d3f49;color:#ffffff;text-decoration:none;font-size:16px;font-weight:600;padding:14px 28px;border-radius:999px">${main.button}</a>
${time ? `<p style="margin:16px 0 0;font-size:14px"><a href="${escapeHtml(suggest)}" style="color:#1d3f49">Suggest another time</a></p>` : ''}</td></tr></table></td></tr>
<tr><td style="padding:28px 32px 0"><p style="margin:0 0 14px;font-size:16px;font-weight:700">On the call</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${steps.map(([title, body], i) => `
<tr><td width="28" valign="top" style="padding:0 14px 16px 0"><div style="width:28px;height:28px;line-height:28px;border-radius:14px;background:#3ed598;color:#12333c;text-align:center;font-size:14px;font-weight:700">${i + 1}</div></td>
<td valign="top" style="padding:0 0 16px;font-size:15px;line-height:1.5"><strong>${title}</strong><br><span style="color:#46666f">${body}</span></td></tr>`).join('')}</table></td></tr>
<tr><td style="padding:8px 32px 32px;font-size:16px;line-height:1.6">
<p style="margin:0 0 20px">Rather talk now? Call <a href="${PHONE.href}" style="color:#1d3f49;font-weight:600;white-space:nowrap">${PHONE.text}</a> or just reply to this email.</p>
<p style="margin:0">Talk soon,<br><strong>The GekkoAI team</strong></p></td></tr>
<tr><td style="padding:20px 32px;background:#f6faf8;font-size:12px;line-height:1.6;color:#5a757d"><a href="${SITE}" style="color:#1d3f49">gekko-ai.com</a> &nbsp;·&nbsp; <a href="mailto:${SALES_EMAIL}" style="color:#1d3f49">${SALES_EMAIL}</a><br>${why}</td></tr>
</table></td></tr></table></body></html>`;

  const text = [
    `Hi ${name ?? 'there'},`, intro,
    time ? `You asked for a call on ${time}.\nReply "yes" to confirm, or send us a better time.` : 'When is a good time to talk? Reply with a few days and times that work for you.',
    `On the call:\n${steps.map(([title, body], i) => `${i + 1}. ${title}. ${body}`).join('\n')}`,
    `Rather talk now? Call ${PHONE.text} or just reply to this email.`,
    `Talk soon,\nThe GekkoAI team\n${SITE}`, why,
  ].join('\n\n');
  return { subject, html, text };
}

/** Sends the reply. The key stops Resend from sending it twice if a request is repeated. Throws when Resend rejects it. */
export async function sendWelcomeEmail(to: string, lead: WelcomeLead, { apiKey, key }: { apiKey: string; key: string }, fetchFn: typeof fetch = fetch): Promise<void> {
  const res = await fetchFn('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `lead-welcome/${key}` },
    body: JSON.stringify({ from: `GekkoAI <${SALES_EMAIL}>`, reply_to: SALES_EMAIL, to: [to], ...buildWelcomeEmail(lead) }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}`);
}
