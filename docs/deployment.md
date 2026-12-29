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
   `https://crm.gekko-ai.com` and add `https://crm.gekko-ai.com/auth/set-password` to the redirect URLs.
4. Under Auth → SMTP, connect Resend (or another SMTP provider) so invite and reset emails come from your domain.
5. Set Edge Function secrets and deploy the functions:
   ```bash
   npx supabase secrets set LEAD_ALLOWED_ORIGINS="https://gekko-ai.com,https://www.gekko-ai.com" \
     IP_HASH_SALT="$(openssl rand -hex 32)" CRM_URL="https://crm.gekko-ai.com" LEAD_GLOBAL_HOURLY_LIMIT=500
   # optional admin email on new leads:
   npx supabase secrets set RESEND_API_KEY=... RESEND_FROM_EMAIL="CRM <crm@<domain>>" ADMIN_NOTIFICATION_EMAIL=you@<domain>
   npx supabase functions deploy lead-submit --no-verify-jwt
   npx supabase functions deploy admin-invite
   npx supabase functions deploy lead-notify
   npx supabase functions deploy sheet-sync
   ```
   `sheet-sync` also needs the secrets listed in [google-leads-plan.md](google-leads-plan.md) and a long random
   `SHEET_SYNC_SECRET`. Its schedule stays idle until Vault holds the function's address and the same secret:
   ```sql
   select vault.create_secret('https://<ref>.supabase.co/functions/v1/sheet-sync', 'sheet_sync_url');
   select vault.create_secret('<the same SHEET_SYNC_SECRET>', 'sheet_sync_secret');
   ```
6. Create the owner (works only while the project has no users):
   ```bash
   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<secret> CRM_URL=https://crm.gekko-ai.com \
     node scripts/create-owner.mjs you@<domain>
   ```
   Keep the service-role key out of the repository and shell history. Use it only for this step.

## 2. CRM frontend (Azure Static Web Apps)

1. Create a Static Web App on the **Free** plan with deployment source **Other**, so Azure doesn't add its own workflow.
2. In GitHub, under Settings → Secrets and variables → Actions, add:

   | Kind | Name | Value |
   |---|---|---|
   | Variable | `VITE_SUPABASE_URL` | `https://<ref>.supabase.co` |
   | Variable | `VITE_SUPABASE_PUBLISHABLE_KEY` | The `sb_publishable_…` key. Never a secret key |
   | Secret | `AZURE_STATIC_WEB_APPS_API_TOKEN` | Static Web App → Manage deployment token |

3. Run **Actions → Deploy CRM → Run workflow**. The button appears once `.github/workflows/deploy-crm.yml` is on the
   default branch. It runs all app checks before publishing.
4. At the DNS host, add a `CNAME` record from `crm` to the app's `….azurestaticapps.net` address. Then add
   `crm.gekko-ai.com` under Custom domains. The certificate is free and automatic.

Page routing, caching and security headers are in `apps/crm/public/staticwebapp.config.json`. The content security
policy allows only `*.supabase.co`, so update it if Supabase ever gets a custom domain.

### Free plans: testing only

- **Supabase Free** has no automatic backups and pauses after a week without activity. Use test data, and move to Pro
  before bringing in real leads.
- **Azure Static Web Apps Free** is meant for personal projects and has no SLA. Move to Standard for daily business use.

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
