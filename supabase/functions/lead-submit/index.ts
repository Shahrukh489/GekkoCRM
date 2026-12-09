// Public website lead submission endpoint.
// POST /functions/v1/lead-submit  (JSON)  — no user JWT; protected by origin allow-list,
// body size limit, honeypot/timing spam checks, per-IP + global rate limits and idempotency keys.
import { validateLeadSubmission, isOriginAllowed } from '../_shared/lead-validation.ts';
import { clientIp, corsHeaders, escapeHtml, json, sha256Hex } from '../_shared/http.ts';
import { adminClient } from '../_shared/supabase.ts';

const MAX_BODY_BYTES = 32 * 1024;

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  const allowed = isOriginAllowed(origin, Deno.env.get('LEAD_ALLOWED_ORIGINS'));
  const cors = corsHeaders(origin, allowed);

  if (req.method === 'OPTIONS') return new Response(null, { status: allowed ? 204 : 403, headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405, cors);
  if (!allowed) return json({ ok: false, error: 'Origin not allowed' }, 403, cors);
  if (!(req.headers.get('content-type') ?? '').includes('application/json')) {
    return json({ ok: false, error: 'Expected application/json' }, 415, cors);
  }

  const raw = await req.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) return json({ ok: false, error: 'Payload too large' }, 413, cors);

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: 'Invalid JSON' }, 400, cors);
  }
  const headerKey = req.headers.get('idempotency-key');
  if (headerKey && !body.idempotency_key) body.idempotency_key = headerKey;

  const db = adminClient();
  const ipHash = await sha256Hex(`${Deno.env.get('IP_HASH_SALT') ?? 'dev-salt'}:${clientIp(req)}`);
  const ua = req.headers.get('user-agent') ?? '';

  const { data: cfgRow } = await db.from('app_settings').select('value').eq('key', 'lead_capture').maybeSingle();
  const cfg = (cfgRow?.value ?? {}) as { rate_limit_per_ip_per_hour?: number; min_fill_seconds?: number };

  // Rate limits: per IP and a global ceiling to cap abuse cost.
  const [ipOk, globalOk] = await Promise.all([
    db.rpc('hit_rate_limit', { p_bucket: `lead:ip:${ipHash}`, p_max: cfg.rate_limit_per_ip_per_hour ?? 10, p_window_seconds: 3600 }),
    db.rpc('hit_rate_limit', { p_bucket: 'lead:global', p_max: Number(Deno.env.get('LEAD_GLOBAL_HOURLY_LIMIT') ?? 500), p_window_seconds: 3600 }),
  ]);
  if (ipOk.error || globalOk.error) {
    console.error('rate limit check failed', ipOk.error ?? globalOk.error);
    return json({ ok: false, error: 'Temporarily unavailable' }, 503, cors);
  }
  if (!ipOk.data || !globalOk.data) {
    return json({ ok: false, error: 'Too many submissions. Please try again later.' }, 429, { ...cors, 'Retry-After': '3600' });
  }

  const result = validateLeadSubmission(body, { minFillSeconds: cfg.min_fill_seconds ?? 3 });

  if (!result.ok && result.kind === 'spam') {
    await db.rpc('log_rejected_submission', { p: body, p_reason: `spam:${result.reason}`, p_ip_hash: ipHash, p_user_agent: ua });
    // Respond like a success so bots learn nothing, but never signal "recorded" (no ad conversion fires).
    return json({ ok: true, recorded: false }, 200, cors);
  }
  if (!result.ok) {
    await db.rpc('log_rejected_submission', { p: body, p_reason: 'invalid', p_ip_hash: ipHash, p_user_agent: ua });
    return json({ ok: false, error: 'Please check the highlighted fields.', fields: result.errors }, 422, cors);
  }

  const { data, error } = await db.rpc('ingest_lead_submission', { p: result.data, p_ip_hash: ipHash, p_user_agent: ua });
  if (error) {
    console.error('ingest failed', error);
    return json({ ok: false, error: 'We could not save your request. Please try again.' }, 500, cors);
  }

  const out = data as { status: string; submission_id: string; name: string; email: string | null; lead_id: string };

  if (out.status !== 'replayed') {
    const task = notifyAdminByEmail(out, result.data.requested_service, result.data.message).catch((e) =>
      console.error('admin email failed', e),
    );
    // Keep the response fast; finish the email in the background when supported.
    // deno-lint-ignore no-explicit-any
    (globalThis as any).EdgeRuntime?.waitUntil?.(task);
  }

  return json({ ok: true, recorded: true, submission_id: out.submission_id, replayed: out.status === 'replayed' }, 200, cors);
});

async function notifyAdminByEmail(
  lead: { status: string; name: string; email: string | null; lead_id: string },
  service: string | null,
  message: string | null,
) {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  const to = Deno.env.get('ADMIN_NOTIFICATION_EMAIL');
  const from = Deno.env.get('RESEND_FROM_EMAIL');
  if (!apiKey || !to || !from) return; // email notifications not configured; in-app notification already created
  const crmUrl = Deno.env.get('CRM_URL') ?? 'http://localhost:5173';
  const html = `
    <h2>${lead.status === 'created' ? 'New lead' : 'Returning lead'}: ${escapeHtml(lead.name)}</h2>
    <p><strong>Email:</strong> ${escapeHtml(lead.email ?? '—')}<br/>
       <strong>Service:</strong> ${escapeHtml(service ?? '—')}</p>
    ${message ? `<p>${escapeHtml(message).replace(/\n/g, '<br/>')}</p>` : ''}
    <p><a href="${crmUrl}/leads/${lead.lead_id}">Open in CRM</a></p>`;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject: `New lead: ${lead.name}`, html }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
}
