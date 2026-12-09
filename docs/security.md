# Security model

## Access

- **Invite-only.** Email signups are disabled in Auth. As defence in depth, the `handle_new_user` trigger rejects any
  account without an open invitation; the first account on an empty project is the one exception and becomes owner.
- **Roles** (rank based): `viewer` (read) < `sales` (create and edit) < `admin` (settings, team, hard delete) < `owner`.
- **Server-side enforcement:** every table has RLS. Policies call `has_role()`, which reads the caller's *active*
  profile, so deactivating a user cuts access immediately. Privileged functions (`merge_leads`,
  `convert_lead_to_customer`, `rescore_leads`) check roles internally. Role and activation changes go through a
  trigger that blocks self-escalation, blocks non-owners from touching owners, and keeps at least one active owner.
- **Anonymous role:** all table privileges and function execute rights are revoked, and default privileges are
  revoked for future objects too. Tests in `supabase/tests/database/rls.test.sql` assert this.
- **Backend-only functions:** `ingest_lead_submission`, `log_rejected_submission` and `hit_rate_limit` run only
  with the service role. Edge Functions call them after their own checks.

## Public endpoint (`lead-submit`)

Origin allow-list, a 32 KB body cap, JSON-only, per-IP and global fixed-window rate limits, honeypot, a minimum fill
time, a link-count spam heuristic, strict field validation with length limits, control-character stripping, and
idempotency keys. The `source` is forced to `website`, so callers cannot spoof Meta or Google Ads attribution.
Rejected submissions are logged with field names only, never values. IPs are stored as salted hashes.

## Secrets

Only the Supabase URL and the **publishable** key reach the browser. The service-role key, Resend key and later the
Stripe, Meta and Google secrets live only in Edge Function secrets. `.env*` files are git-ignored; only `.example`
templates are committed.

## Audit

`audit_logs` records inserts, updates and deletes with actor, before and after values, for profiles, invitations,
companies, contacts, leads, products, customers, customer services, stages, deals, tasks and consent records. Only
admins can read it.

## Untrusted content

Lead messages, notes and future email and AI content are rendered as text (React escapes them). Lead-supplied
websites open with `rel="noopener noreferrer nofollow"`. CSV exports neutralise formula injection. Search input is
stripped of PostgREST filter syntax before it is used in filters.
