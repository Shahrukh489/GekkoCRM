# GeckoAI CRM

The private CRM for GeckoAI: website lead capture, lead management, sales pipeline, customers and tasks, with
revenue, marketing, automation and AI phases to follow.

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui, Lucide, Recharts, TanStack Query, dnd-kit
- **Backend:** Supabase (Postgres with row-level security, Auth, Edge Functions on Deno)
- **Website integration:** a 3 KB drop-in script (`packages/lead-capture`) that captures attribution and posts forms

## Status

| Phase | Scope | Status |
|---|---|---|
| 1. Foundation | Schema and RLS, invite-only auth, dashboard, lead capture endpoint, leads, pipeline, customers, tasks, settings | ✅ Built and tested locally |
| 2. Revenue | Stripe payments, subscriptions, invoices, payment links, proposals, revenue reports | Not started |
| 3. Marketing | Meta Lead Ads, Google Ads offline/enhanced conversions, ad spend, campaign ROI | Not started |
| 4. Automation | Resend email workflows, follow-up sequences, conversations, calendar, notifications | Calendar and appointments built; the rest not started |
| 5. Intelligence | AI sales assistant, "What should I do today?", advanced analytics | Not started |

Sections for later phases appear in the navigation marked **Soon**. They state what is coming and never show invented data.

## Architecture

```
Website (existing)                         CRM (crm.<your-domain>)
  gecko-leads.js ──POST──▶ Edge Function lead-submit ──▶ Postgres (RLS)  ◀── React app (publishable key + user JWT)
  (attribution,            (origin allow-list, rate limit,  ingest_lead_submission():     │
   honeypot, retry,         validation, spam checks,        idempotency, dedupe,          └─ admin-invite Edge Function
   gtag after save)         IP hashing)                     attribution, task, notify
```

- **Money** is stored as `bigint` cents. **Timestamps** are `timestamptz` (UTC) and shown in each user's time zone (top bar or Settings → Profile; new users start in Central Time).
- **Revenue honesty:** a Closed Won deal creates or links a customer with status `pending_payment`. The dashboard's
  "Contracted MRR" is labelled *Est.*; collected revenue only arrives with Stripe in Phase 2.
- **Security model:** anonymous users have no table access. Every CRM user can read; `sales` and above can write;
  `admin` and above manage settings and hard deletes; only `owner` manages owners. Enforcement is in Postgres (RLS
  plus guarded functions), not only in the UI. See [docs/security.md](docs/security.md).

## Repository layout

```
apps/crm/                    React admin app
  src/features/<area>/       dashboard, leads, pipeline, customers, tasks, settings, auth
  src/components/ui/         shadcn/ui primitives
  src/components/{layout,common,crm}/   shell, shared widgets, timeline/tasks
  src/lib/                   supabase client, generated DB types, formatting, CSV, date ranges
packages/lead-capture/       drop-in website script (built to apps/crm/public/gecko-leads.js)
supabase/
  migrations/                SQL schema, business logic, RLS (applied in order)
  functions/lead-submit/     public website lead endpoint
  functions/admin-invite/    invite team members (admin only)
  functions/lead-notify/     admin email for leads added or imported in the CRM
  functions/sheet-sync/      Google Sheets leads → CRM every 5 minutes, with automatic replies
  functions/_shared/         validation (unit tested), HTTP helpers, clients
  tests/database/            pgTAP tests: RLS, ingestion, deals, merging
  seed.sql                   DEVELOPMENT-ONLY sample data (local `db reset` only)
scripts/create-owner.mjs     bootstrap the first owner on a new project
docs/                        website integration, deployment and operations, security
```

## Local development

Prerequisites: Node 20+, Docker Desktop (running), and the Supabase CLI (`npx supabase` works).

```bash
npm install
npx supabase start                       # local Postgres, Auth, Edge runtime, Studio, Mailpit
cp apps/crm/.env.example apps/crm/.env.local
#   set VITE_SUPABASE_PUBLISHABLE_KEY to the PUBLISHABLE_KEY printed by `supabase start`
cp supabase/functions/.env.example supabase/functions/.env
npx supabase functions serve --env-file supabase/functions/.env   # in a second terminal
npm run dev                              # http://localhost:5173
```

Sign in with the seeded development account: **owner@geckoai.local / DevPassword123!**
(`sales@geckoai.local` has the same password). These exist only in your local database.

Useful local URLs: Studio at http://127.0.0.1:54323 and Mailpit (captures all email, including invites) at http://127.0.0.1:54324.

| Command | What it does |
|---|---|
| `npm run check` | lint, typecheck, unit tests and production build (run after every change) |
| `npm test` | Vitest unit tests (validation, money/time zones, CSV, pipeline math, lead-capture script) |
| `npm run test:db` | pgTAP database tests (needs the local stack) |
| `npm run db:reset` | re-apply migrations and the dev seed locally |
| `npm run phones:convert` | preview converting saved phone numbers to E.164; changes nothing unless run with `--apply --backup=<file>` |
| `npm run db:types` | regenerate `apps/crm/src/lib/database.types.ts` after schema changes |

Try a website submission locally:

```bash
curl -X POST http://127.0.0.1:54321/functions/v1/lead-submit \
  -H "Content-Type: application/json" -H "Origin: http://localhost:3000" \
  -d '{"name":"Test Person","email":"test@example.com","service":"AI automation","form_type":"demo","idempotency_key":"local-test-0001"}'
```

## Deployment

See [docs/deployment.md](docs/deployment.md) for production setup, the owner bootstrap, backups and data retention.
**Nothing has been deployed.** Creating the production Supabase project and deploying need your approval.

## Connecting the website

See [docs/website-integration.md](docs/website-integration.md). The website's code was not available when Phase 1
was built, so its forms still need to be connected (two lines of markup per site).

## Integrations needing external accounts or approval

| Integration | Needed from you | Phase |
|---|---|---|
| Supabase (production) | A project (free tier is fine to start), then run migrations | 1 (deploy) |
| Resend | API key and verified sending domain (optional now, for new-lead admin emails) | 1 (optional) / 4 |
| Stripe | Account, test-mode secret key, webhook signing secret | 2 |
| Meta Lead Ads | Meta app, Page connection, `leads_retrieval` app review | 3 |
| Google Ads | API developer token (approval required), OAuth client, conversion action IDs | 3 |
| Gmail / Google Calendar | Google Cloud OAuth client and consent screen verification | 4 |
| AI provider | API key | 5 |
