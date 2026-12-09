// Invite a team member (admin+ only). POST { email, role, full_name? }
import { json } from '../_shared/http.ts';
import { adminClient, userClient } from '../_shared/supabase.ts';

const ROLES = ['admin', 'sales', 'viewer'];
const CORS = {
  'Access-Control-Allow-Origin': Deno.env.get('CRM_URL') ?? 'http://localhost:5173',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  Vary: 'Origin',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405, CORS);

  const auth = req.headers.get('authorization');
  if (!auth) return json({ error: 'Unauthorized' }, 401, CORS);

  const asUser = userClient(auth);
  const { data: isAdmin, error: roleErr } = await asUser.rpc('has_role', { min_role: 'admin' });
  if (roleErr || !isAdmin) return json({ error: 'Only administrators can invite team members' }, 403, CORS);
  const { data: me } = await asUser.auth.getUser();

  let body: { email?: string; role?: string; full_name?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid JSON' }, 400, CORS);
  }
  const email = (body.email ?? '').trim().toLowerCase();
  const role = body.role ?? 'sales';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json({ error: 'Enter a valid email' }, 422, CORS);
  if (!ROLES.includes(role)) return json({ error: 'Invalid role' }, 422, CORS);

  const admin = adminClient();
  const { data: existing } = await admin.from('profiles').select('id').eq('email', email).maybeSingle();
  if (existing) return json({ error: 'This person already has access' }, 409, CORS);

  // Replace any open invitation for this email.
  await admin.from('invitations').update({ revoked_at: new Date().toISOString() })
    .eq('email', email).is('accepted_at', null).is('revoked_at', null);

  const { data: inv, error: invErr } = await admin.from('invitations')
    .insert({ email, role, invited_by: me.user?.id }).select('id').single();
  if (invErr) return json({ error: invErr.message }, 400, CORS);

  const redirectTo = `${Deno.env.get('CRM_URL') ?? 'http://localhost:5173'}/auth/set-password`;
  const { error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo, data: { full_name: body.full_name ?? '' } });
  if (error) {
    await admin.from('invitations').update({ revoked_at: new Date().toISOString() }).eq('id', inv.id);
    return json({ error: error.message }, 400, CORS);
  }
  return json({ ok: true }, 200, CORS);
});
