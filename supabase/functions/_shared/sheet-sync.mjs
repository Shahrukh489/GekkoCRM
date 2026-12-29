// Adds new rows from the lead Google Sheets to the CRM. Used by the sheet-sync Edge Function, which runs
// every 5 minutes, and by scripts/sync-google-sheets.mjs for trial runs. Runtime-neutral (Deno + Node).
import { buildLeadEmail, sendAdminEmail } from './lead-email.ts';
import { sendWelcomeEmail } from './lead-welcome-email.ts';
import { formatPhone } from './phone.ts';
import { parseSheet, SHEETS } from './sheet-leads.mjs';

async function request(what, url, init = {}) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  // Error bodies can repeat submitted data, so log only the status and error code.
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(`${what} failed: ${res.status} ${body?.error?.status ?? body?.code ?? body?.error ?? ''}`.trim());
  }
  return res.json();
}

const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** A signed request for a read-only Google Sheets token. key: the service account's JSON key, parsed. */
export async function googleAssertion(key, now = Math.floor(Date.now() / 1000)) {
  const utf8 = new TextEncoder();
  const part = (o) => base64url(utf8.encode(JSON.stringify(o)));
  const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/spreadsheets.readonly', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`;
  const der = Uint8Array.from(atob(key.private_key.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0));
  const signer = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  return `${unsigned}.${base64url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', signer, utf8.encode(unsigned))))}`;
}

async function googleToken(key) {
  const body = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: await googleAssertion(key) });
  return (await request('Google sign-in', 'https://oauth2.googleapis.com/token', { method: 'POST', body })).access_token;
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
  if (on.length && !apiKey) throw new Error('AUTO_REPLY needs RESEND_API_KEY');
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

const NEEDED = ['FACEBOOK_SHEET_ID', 'WEBSITE_SHEET_ID', 'SYNC_SINCE', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'];

/** Sync every sheet. Returns true when all of it worked; what happened goes to `log`. */
export async function runSync({ env, googleKey, dryRun = false, log = console.log }) {
  const missing = NEEDED.filter((k) => !env[k]);
  if (missing.length) throw new Error(`Missing settings: ${missing.join(', ')}`);
  const since = new Date(env.SYNC_SINCE);
  if (Number.isNaN(since.getTime())) throw new Error('SYNC_SINCE is not a valid date');

  const crm = crmClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const reply = autoReply({ sheets: env.AUTO_REPLY, apiKey: env.RESEND_API_KEY, crm });
  const notify = (saved, p) => sendAdminEmail(
    buildLeadEmail({ kind: saved.status, lead_id: saved.lead_id, name: saved.name, email: saved.email, phone: p.phone, phone_e164: p.phone_e164, phone_country: p.phone_country, phone_ext: p.phone_ext, business_name: p.business_name, service: p.requested_service, source: p.source, message: p.message }, env.CRM_URL),
    { apiKey: env.RESEND_API_KEY, from: env.RESEND_FROM_EMAIL, to: env.ADMIN_NOTIFICATION_EMAIL },
  );
  const token = await googleToken(googleKey);
  const ids = { facebook: env.FACEBOOK_SHEET_ID, website: env.WEBSITE_SHEET_ID };

  let ok = true;
  for (const kind of Object.keys(SHEETS)) {
    try {
      const { values = [] } = await request(`Reading the ${kind} sheet`, `https://sheets.googleapis.com/v4/spreadsheets/${ids[kind]}/values/${encodeURIComponent(`'${SHEETS[kind].tab}'`)}`, { headers: { Authorization: `Bearer ${token}` } });
      const count = await syncSheet({ kind, values, since, crm, notify, reply, dryRun, log });
      if (count.failed) ok = false;
    } catch (e) {
      log(`${kind}: ${e.message}`); // one broken sheet must not stop the other
      ok = false;
    }
  }
  return ok;
}
