// Emails the admin about leads added inside the CRM. POST { lead_id } or { imported: <count> }.
// Website leads are emailed by lead-submit instead. Requires a signed-in user who can edit leads.
import { json } from '../_shared/http.ts';
import { buildImportEmail, buildLeadEmail, sendAdminEmail } from '../_shared/lead-email.ts';
import { formatPhone } from '../_shared/phone.ts';
import { adminClient, userClient } from '../_shared/supabase.ts';

const CRM_URL = Deno.env.get('CRM_URL') ?? 'http://localhost:5173';
const CORS = {
  'Access-Control-Allow-Origin': CRM_URL,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  Vary: 'Origin',
};
const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const MAX_IMPORT = 5000;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405, CORS);

  const auth = req.headers.get('authorization');
  if (!auth) return json({ error: 'Unauthorized' }, 401, CORS);
  const asUser = userClient(auth);
  const { data: canWrite, error: roleErr } = await asUser.rpc('can_write');
  if (roleErr || !canWrite) return json({ error: 'Not allowed' }, 403, CORS);
  const { data: me } = await asUser.auth.getUser();
  if (!me.user) return json({ error: 'Unauthorized' }, 401, CORS);

  let body: { lead_id?: unknown; imported?: unknown } | null;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid JSON' }, 400, CORS);
  }

  let content;
  if (typeof body?.lead_id === 'string' && UUID_RE.test(body.lead_id)) {
    const { data: lead, error } = await asUser.from('leads')
      .select('id,first_name,last_name,email,phone,phone_e164,phone_country,phone_ext,business_name,requested_service,source,message')
      .eq('id', body.lead_id).maybeSingle();
    if (error) return json({ error: 'Could not load the lead' }, 500, CORS);
    if (!lead) return json({ error: 'Lead not found' }, 404, CORS);
    content = buildLeadEmail({
      kind: 'created',
      lead_id: lead.id,
      name: [lead.first_name, lead.last_name].filter(Boolean).join(' ') || lead.business_name || lead.email || formatPhone(lead),
      email: lead.email,
      phone: lead.phone,
      phone_e164: lead.phone_e164,
      phone_country: lead.phone_country,
      phone_ext: lead.phone_ext,
      business_name: lead.business_name,
      service: lead.requested_service,
      source: lead.source,
      message: lead.message,
    }, CRM_URL);
  } else if (Number.isInteger(body?.imported) && (body!.imported as number) > 0 && (body!.imported as number) <= MAX_IMPORT) {
    content = buildImportEmail(body!.imported as number, CRM_URL);
  } else {
    return json({ error: 'Expected lead_id or imported' }, 422, CORS);
  }

  // Cap emails per user so a stuck client or misused account cannot flood the inbox.
  const { data: allowed, error: limitErr } = await adminClient()
    .rpc('hit_rate_limit', { p_bucket: `lead-notify:${me.user.id}`, p_max: 60, p_window_seconds: 3600 });
  if (limitErr) return json({ error: 'Temporarily unavailable' }, 503, CORS);
  if (!allowed) return json({ error: 'Too many notifications' }, 429, CORS);

  try {
    const sent = await sendAdminEmail(content, {
      apiKey: Deno.env.get('RESEND_API_KEY'),
      from: Deno.env.get('RESEND_FROM_EMAIL'),
      to: Deno.env.get('ADMIN_NOTIFICATION_EMAIL'),
    });
    return json({ ok: true, sent }, 200, CORS);
  } catch (e) {
    console.error('lead email failed', e);
    return json({ error: 'The email could not be sent' }, 502, CORS);
  }
});
