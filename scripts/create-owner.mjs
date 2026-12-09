// Bootstrap the first CRM owner on a fresh project (signups are disabled; registration is invite-only).
// Usage:  SUPABASE_URL=https://xxx.supabase.co SUPABASE_SERVICE_ROLE_KEY=... CRM_URL=https://crm.example.com \
//         node scripts/create-owner.mjs you@example.com
// The first account created on an empty project becomes the owner. Every later user needs an invitation.
const email = process.argv[2];
const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, CRM_URL = 'http://localhost:5173' } = process.env;

if (!email || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Usage: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/create-owner.mjs <email>');
  process.exit(1);
}

const res = await fetch(`${SUPABASE_URL}/auth/v1/invite?redirect_to=${encodeURIComponent(`${CRM_URL}/auth/set-password`)}`, {
  method: 'POST',
  headers: { apikey: SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email }),
});
const body = await res.text();
if (!res.ok) {
  console.error(`Failed (${res.status}): ${body}`);
  console.error('If the project already has users, invite new people from Settings → Team instead.');
  process.exit(1);
}
console.log(`Invitation sent to ${email}. Open the link to set a password; this account is the CRM owner.`);
