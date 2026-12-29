// Adds new rows from the lead Google Sheets to the CRM.
// Usage: npm run sync:sheets [-- --dry-run]      Settings: .env.sheets.local (see scripts/sheets.env.example)
import { createSign } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { buildLeadEmail, sendAdminEmail } from '../supabase/functions/_shared/lead-email.ts';
import { sendWelcomeEmail } from '../supabase/functions/_shared/lead-welcome-email.ts';
import { formatPhone } from '../supabase/functions/_shared/phone.ts';
import { parseSheet, SHEETS } from './lib/sheet-leads.mjs';

const fromRoot = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const readEnv = (p) => (existsSync(fromRoot(p)) ? parseEnv(readFileSync(fromRoot(p), 'utf8')) : {});

async function request(what, url, init = {}) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  // Error bodies can repeat submitted data, so log only the status and error code.
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(`${what} failed: ${res.status} ${body?.error?.status ?? body?.code ?? body?.error ?? ''}`.trim());
  }
  return res.json();
}

async function googleToken(keyFile) {
  const key = JSON.parse(readFileSync(keyFile, 'utf8'));
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const aud = 'https://oauth2.googleapis.com/token';
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/spreadsheets.readonly', aud, iat: now, exp: now + 3600 })}`;
  const assertion = `${unsigned}.${createSign('RSA-SHA256').update(unsigned).sign(key.private_key, 'base64url')}`;
  const { access_token } = await request('Google sign-in', aud, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) });
  return access_token;
}

export function crmClient(url, key) {
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  return {
    async syncedKeys(keys) {
      const found = new Set();
      for (let i = 0; i < keys.length; i += 50) {
        const list = keys.slice(i, i + 50).map((k) => `"${k.replace(/["\\]/g, '\\$&')}"`).join(',');
        const rows = await request('CRM lookup', `${url}/rest/v1/lead_submissions?select=idempotency_key&idempotency_key=in.(${encodeURIComponent(list)})`, { headers });
        rows.forEach((r) => found.add(r.idempotency_key));
      }
      return found;
    },
    logReply: (lead_id) => request('CRM note', `${url}/rest/v1/activities`, { method: 'POST', headers: { ...headers, Prefer: 'return=representation' }, body: JSON.stringify({ type: 'system', subject: 'Automatic reply emailed, asking to schedule a call', lead_id }) }),
    ingest: (p) => request('CRM save', `${url}/rest/v1/rpc/ingest_lead_submission`, { method: 'POST', headers, body: JSON.stringify({ p }) }),
  };
}

/** The automatic reply to a new lead, for the sheets named in AUTO_REPLY (such as "facebook" or "facebook,website"). Off when empty. */
export function autoReply({ sheets, apiKey, crm, send = sendWelcomeEmail }) {
  const on = (sheets ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const unknown = on.filter((s) => !Object.hasOwn(SHEETS, s));
  if (unknown.length) throw new Error(`AUTO_REPLY has an unknown sheet: ${unknown.join(', ')}`);
  if (on.length && !apiKey) throw new Error('AUTO_REPLY needs RESEND_API_KEY in supabase/functions/.env');
  return async (kind, saved, p) => {
    if (!on.includes(kind) || saved.status !== 'created' || !p.email) return;
    await send(p.email, { name: saved.name, message: p.message }, { apiKey, key: saved.lead_id });
    await crm.logReply(saved.lead_id);
  };
}

/** Sync one sheet. Logs row numbers and counts only, never contact details. */
export async function syncSheet({ kind, values, since, crm, dryRun = false, notify = async () => {}, reply = async () => {}, log = console.log }) {
  const { leads, problems, older } = parseSheet(kind, values, since);
  const done = await crm.syncedKeys(leads.map((l) => l.payload.idempotency_key));
  const fresh = leads.filter((l) => !done.has(l.payload.idempotency_key));
  const count = { created: 0, updated: 0, replayed: 0, failed: 0 };
  for (const { row, payload } of dryRun ? [] : fresh) {
    try {
      const saved = await crm.ingest({ ...payload, phone_display: formatPhone(payload) });
      count[saved.status]++;
      if (saved.status !== 'replayed') await notify(saved, payload).catch((e) => log(`${kind} row ${row}: saved, but the email failed (${String(e.message).slice(0, 10)})`));
      await reply(kind, saved, payload).catch((e) => log(`${kind} row ${row}: saved, but the automatic reply had a problem (${String(e.message).slice(0, 12)})`));
    } catch (e) {
      count.failed++;
      log(`${kind} row ${row}: ${e.message}`);
    }
  }
  problems.forEach((p) => log(`${kind} row ${p.row}: skipped, ${p.reason}`));
  log(`${kind}: ${dryRun ? `${fresh.length} would be added or updated` : `${count.created} added, ${count.updated} updated, ${count.failed} failed`}, ${done.size} already synced, ${older} before the start date, ${problems.length} skipped`);
  return count;
}

async function main() {
  const env = { ...readEnv('.env.sheets.local'), ...process.env };
  const need = ['GOOGLE_SERVICE_ACCOUNT_FILE', 'FACEBOOK_SHEET_ID', 'WEBSITE_SHEET_ID', 'SYNC_SINCE', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'].filter((k) => !env[k]);
  if (need.length) throw new Error(`Missing in .env.sheets.local: ${need.join(', ')}`);
  const since = new Date(env.SYNC_SINCE);
  if (Number.isNaN(since.getTime())) throw new Error('SYNC_SINCE is not a valid date');

  const mail = readEnv('supabase/functions/.env');
  const notify = (saved, p) => sendAdminEmail(
    buildLeadEmail({ kind: saved.status, lead_id: saved.lead_id, name: saved.name, email: saved.email, phone: p.phone, phone_e164: p.phone_e164, phone_country: p.phone_country, phone_ext: p.phone_ext, business_name: p.business_name, service: p.requested_service, source: p.source, message: p.message }, env.CRM_URL ?? mail.CRM_URL),
    { apiKey: mail.RESEND_API_KEY, from: mail.RESEND_FROM_EMAIL, to: mail.ADMIN_NOTIFICATION_EMAIL },
  );
  const crm = crmClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const reply = autoReply({ sheets: env.AUTO_REPLY, apiKey: mail.RESEND_API_KEY, crm });
  const token = await googleToken(env.GOOGLE_SERVICE_ACCOUNT_FILE);
  const ids = { facebook: env.FACEBOOK_SHEET_ID, website: env.WEBSITE_SHEET_ID };

  console.log(new Date().toISOString());
  for (const kind of Object.keys(SHEETS)) {
    try {
      const { values = [] } = await request(`Reading the ${kind} sheet`, `https://sheets.googleapis.com/v4/spreadsheets/${ids[kind]}/values/${encodeURIComponent(`'${SHEETS[kind].tab}'`)}`, { headers: { Authorization: `Bearer ${token}` } });
      const count = await syncSheet({ kind, values, since, crm, notify, reply, dryRun: process.argv.includes('--dry-run') });
      if (count.failed) process.exitCode = 1;
    } catch (e) {
      console.error(`${kind}: ${e.message}`); // one broken sheet must not stop the other
      process.exitCode = 1;
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
