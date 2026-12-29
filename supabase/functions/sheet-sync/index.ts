// Copies new leads from the Google Sheets into the CRM. The database calls this every 5 minutes (see the
// sheet_sync_schedule migration) with a shared secret. POST {} to sync, { dry_run: true } to only count.
import { json, sha256Hex } from '../_shared/http.ts';
import { sendAdminEmail } from '../_shared/lead-email.ts';
import { runSync } from '../_shared/sheet-sync.mjs';
import { adminClient } from '../_shared/supabase.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const secret = Deno.env.get('SHEET_SYNC_SECRET');
  // Comparing hashes keeps the response time from revealing how much of a guess was right.
  if (!secret || (await sha256Hex(req.headers.get('x-sync-secret') ?? '')) !== (await sha256Hex(secret))) {
    return json({ error: 'Unauthorized' }, 401);
  }
  const body = await req.json().catch(() => null);
  const dryRun = body?.dry_run === true;

  const lines: string[] = [];
  const log = (line: string) => { lines.push(line); console.log(line); };
  let ok = false;
  try {
    const env = Deno.env.toObject();
    ok = await runSync({ env, googleKey: JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON ?? 'null'), dryRun, log });
  } catch (e) {
    // JSON errors can quote the key, so never log those.
    log(e instanceof SyntaxError ? 'GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON' : (e as Error).message);
  }
  if (!ok && !dryRun) await alertAdmin(lines).catch((e) => console.error('alert failed', (e as Error).message));
  return json({ ok, log: lines }, ok ? 200 : 500);
});

/** At most one email every 6 hours, however often the sync fails. */
async function alertAdmin(lines: string[]) {
  const { data: allowed, error } = await adminClient().rpc('hit_rate_limit', { p_bucket: 'sheet-sync:alert', p_max: 1, p_window_seconds: 21600 });
  if (error || !allowed) return;
  await sendAdminEmail({
    subject: 'Problem with the Google Sheets lead sync',
    html: `<p>The last sync did not finish properly. New leads stay in the Google Sheets and are tried again every 5 minutes.</p><pre>${lines.map((l) => l.replace(/[&<>]/g, ' ')).join('\n')}</pre>`,
  }, { apiKey: Deno.env.get('RESEND_API_KEY'), from: Deno.env.get('RESEND_FROM_EMAIL'), to: Deno.env.get('ADMIN_NOTIFICATION_EMAIL') });
}
