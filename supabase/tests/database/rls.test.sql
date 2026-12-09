-- Row level security & authorization
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

-- Fixtures: a viewer and a user with no profile-level access (deactivated)
insert into public.invitations (email, role) values ('viewer@test.local', 'viewer'), ('inactive@test.local', 'sales');
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'viewer@test.local', '{}'),
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'inactive@test.local', '{}');
update public.profiles set is_active = false where email = 'inactive@test.local';

-- Invite-only: an uninvited account cannot be created
select throws_ok(
  $$insert into auth.users (instance_id, id, aud, role, email) values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', 'intruder@test.local')$$,
  '42501', 'Registration is invite-only', 'uninvited signup is rejected');

-- Anonymous visitors
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$select count(*) from public.leads$$, '42501', null, 'anon cannot read leads');
select throws_ok($$select count(*) from public.customers$$, '42501', null, 'anon cannot read customers');
select throws_ok($$select public.ingest_lead_submission('{"email":"x@y.com"}'::jsonb)$$, '42501', null, 'anon cannot call ingest RPC');
select throws_ok($$insert into public.leads (email) values ('a@b.com')$$, '42501', null, 'anon cannot insert leads');
reset role;

-- Deactivated user sees nothing
set local role authenticated;
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000004","role":"authenticated"}';
select is((select count(*) from public.leads), 0::bigint, 'deactivated user sees no leads');
reset role;

-- Viewer: read only
set local role authenticated;
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated"}';
select ok((select count(*) from public.leads) > 0, 'viewer can read leads');
select throws_ok($$insert into public.leads (email) values ('viewer-made@test.local')$$, '42501', null, 'viewer cannot create leads');
with x as (update public.leads set message = 'hacked' returning 1) select is(count(*), 0::bigint, 'viewer update affects no rows') from x;
select throws_ok($$update public.profiles set role = 'owner' where id = auth.uid()$$, '42501', null, 'viewer cannot escalate own role');
select is((select count(*) from public.audit_logs), 0::bigint, 'viewer cannot read audit logs');
select throws_ok($$select public.merge_leads(gen_random_uuid(), gen_random_uuid())$$, '42501', null, 'viewer cannot merge leads');
reset role;

-- Sales: can write, cannot delete or manage settings
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
select lives_ok($$insert into public.leads (email, first_name) values ('sales-made@test.local', 'Sal')$$, 'sales can create leads');
with x as (delete from public.leads where email = 'sales-made@test.local' returning 1) select is(count(*), 0::bigint, 'sales cannot hard-delete leads') from x;
with x as (update public.app_settings set value = '{}' where key = 'lead_scoring' returning 1) select is(count(*), 0::bigint, 'sales cannot change settings') from x;
select is((select count(*) from public.notifications where user_id <> auth.uid()), 0::bigint, 'users only see their own notifications');
reset role;

select * from finish();
rollback;
