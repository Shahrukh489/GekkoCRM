# Deployment and operations

> Nothing in this repository deploys automatically. Each production step below needs your go-ahead.

## 1. Supabase project

1. Create a project (dashboard or `supabase projects create`). Pick a region near your customers.
2. Link it and apply the migrations. Do **not** run `seed.sql` in production:
   ```bash
   npx supabase link --project-ref <ref>
   npx supabase db push            # applies supabase/migrations only
   ```
3. Under Auth → Providers, keep **Email signups disabled** (the CRM is invite-only). Set Site URL to
   `https://crm.<domain>` and add `https://crm.<domain>/auth/set-password` to the redirect URLs.
4. Under Auth → SMTP, connect Resend (or another SMTP provider) so invite and reset emails come from your domain.
5. Set Edge Function secrets and deploy the functions:
   ```bash
   npx supabase secrets set LEAD_ALLOWED_ORIGINS="https://geckoai.com,https://www.geckoai.com" \
     IP_HASH_SALT="$(openssl rand -hex 32)" CRM_URL="https://crm.<domain>" LEAD_GLOBAL_HOURLY_LIMIT=500
   # optional admin email on new leads:
   npx supabase secrets set RESEND_API_KEY=... RESEND_FROM_EMAIL="CRM <crm@<domain>>" ADMIN_NOTIFICATION_EMAIL=you@<domain>
   npx supabase functions deploy lead-submit --no-verify-jwt
   npx supabase functions deploy admin-invite
   npx supabase functions deploy lead-notify
   ```
6. Create the owner (works only while the project has no users):
   ```bash
   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<secret> CRM_URL=https://crm.<domain> \
     node scripts/create-owner.mjs you@<domain>
   ```
   Keep the service-role key out of the repository and shell history. Use it only for this step.

## 2. CRM frontend (static hosting)

Build with `npm run build`. Deploy `apps/crm/dist` to Vercel, Netlify or Cloudflare Pages on `crm.<domain>`.

- Environment: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (public values only).
- SPA fallback: route all paths to `index.html`.
- Recommended headers: `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`,
  `Content-Security-Policy: default-src 'self'; connect-src 'self' https://<ref>.supabase.co wss://<ref>.supabase.co; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'`.
  `'unsafe-inline'` covers the small theme script in `index.html`.
- `gecko-leads.js` is served from the same host. Website pages load it cross-origin, which is fine for scripts.

## 3. Release checklist

- `npm run check` passes (lint, types, unit tests, build).
- `npm run test:db` passes against a local stack reset from the migrations.
- Run `npx supabase db diff` against production before pushing new migrations, and review destructive changes.
- Test a real website form in production and confirm the lead appears and Google Ads records one conversion.

## Backups

- **Supabase daily backups:** included on paid plans. Point-in-time recovery is an add-on and is recommended once
  revenue data lives here.
- **Independent logical backups:** run weekly and before risky migrations, then store the file encrypted off-platform:
  ```bash
  npx supabase db dump --linked -f backup-schema.sql
  npx supabase db dump --linked --data-only -f backup-data-$(date +%F).sql
  ```
- **Restore drill:** restore into a scratch project at least quarterly.

## Data retention and deletion

- **Day-to-day deletes are soft.** Archiving sets `deleted_at` on leads, customers and deals. Merged duplicates keep
  `merged_into_id`. Archived leads can be restored from the Leads → Archived filter.
- **Hard deletes:** only `admin` and above may run them (RLS). Do these for legal erasure requests, after confirmation.
- **Erasure request:** first delete that lead's `lead_submissions` rows, because their `payload` holds the submitted
  personal data. Then delete the lead row. `attribution_events`, `consent_records`, notes, activities and tasks
  cascade.
  `audit_logs` keeps the history. Redact the matching rows with
  `update audit_logs set old_data = null, new_data = null where record_id = '<id>'`.
- **Suggested retention, scheduled in Phase 4 with pg_cron:** `rate_limits` older than 1 day (already pruned
  opportunistically); rejected `lead_submissions` after 90 days; `notifications` read more than 180 days ago.
  IP addresses are never stored, only salted SHA-256 hashes.
