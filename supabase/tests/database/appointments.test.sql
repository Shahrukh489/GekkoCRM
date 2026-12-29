-- Appointments: rules, activity log, merge/convert, permissions
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into public.leads (id, first_name, email) values
  ('60000000-0000-4000-8000-000000000001', 'Primary', 'appt.primary@example.org'),
  ('60000000-0000-4000-8000-000000000002', 'Dup', 'appt.dup@example.org');

select throws_ok($$insert into public.appointments (title, starts_at, ends_at) values ('x', now(), now() + interval '1 hour')$$, '23514', null, 'needs a lead or customer');
select throws_ok($$insert into public.appointments (title, starts_at, ends_at, lead_id) values ('x', now(), now(), '60000000-0000-4000-8000-000000000001')$$, '23514', null, 'must end after it starts');

insert into public.appointments (id, title, type, starts_at, ends_at, lead_id) values
  ('61000000-0000-4000-8000-000000000001', 'Demo', 'website_demo', '2027-01-05 20:00Z', '2027-01-05 20:30Z', '60000000-0000-4000-8000-000000000002');
select is((select body from public.activities where subject = 'Appointment created: Demo'), '2027-01-05T20:00:00Z', 'creation is logged');
update public.appointments set status = 'requested', notes = 'n' where title = 'Demo';
select is((select count(*) from public.activities where type = 'appointment' and lead_id = '60000000-0000-4000-8000-000000000002'), 1::bigint, 'other edits are not logged');
update public.appointments set starts_at = '2027-01-06 20:00Z', ends_at = '2027-01-06 20:30Z' where title = 'Demo';
select is((select body from public.activities where subject = 'Appointment rescheduled: Demo'), 'From 2027-01-05T20:00:00Z to 2027-01-06T20:00:00Z', 'rescheduling is logged');
update public.appointments set status = 'canceled' where title = 'Demo';
select is((select count(*) from public.activities where subject = 'Appointment canceled: Demo'), 1::bigint, 'canceling is logged');
select is((select count(*) from public.appointments where title = 'Demo'), 1::bigint, 'canceling keeps the record');
update public.appointments set status = 'completed' where title = 'Demo';
select is((select count(*) from public.activities where subject = 'Appointment completed: Demo'), 1::bigint, 'completing is logged');

select public.merge_leads('60000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000002');
select is((select lead_id from public.appointments where title = 'Demo'), '60000000-0000-4000-8000-000000000001'::uuid, 'merge moves the appointment');
select public.convert_lead_to_customer('60000000-0000-4000-8000-000000000001');
select is((select a.customer_id from public.appointments a where title = 'Demo'),
          (select converted_customer_id from public.leads where id = '60000000-0000-4000-8000-000000000001'), 'conversion attaches the customer');
select isnt((select customer_id from public.appointments where title = 'Demo'), null, 'customer is set');
insert into public.appointments (title, starts_at, ends_at, lead_id) values ('Later', now() + interval '1 day', now() + interval '25 hours', '60000000-0000-4000-8000-000000000001');
select isnt((select customer_id from public.appointments where title = 'Later'), null, 'booking a converted lead also links the customer');

-- Permissions
insert into public.invitations (email, role) values ('viewer2@test.local', 'viewer');
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'viewer2@test.local', '{}');
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$select count(*) from public.appointments$$, '42501', null, 'anon cannot read appointments');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000005","role":"authenticated"}';
select is((select count(*) from public.appointments), 2::bigint, 'viewer can read');
select throws_ok($$insert into public.appointments (title, starts_at, ends_at, lead_id) values ('v', now(), now() + interval '1 hour', '60000000-0000-4000-8000-000000000001')$$, '42501', null, 'viewer cannot create');
with x as (update public.appointments set title = 'hacked' returning 1) select is(count(*), 0::bigint, 'viewer cannot edit') from x;
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
select lives_ok($$insert into public.appointments (title, starts_at, ends_at, lead_id) values ('By sales', now() + interval '2 days', now() + interval '49 hours', '60000000-0000-4000-8000-000000000001')$$, 'sales can create');
select is((select actor_id from public.activities where subject = 'Appointment created: By sales'), '00000000-0000-4000-8000-000000000002'::uuid, 'the log names who did it');
with x as (delete from public.appointments returning 1) select is(count(*), 0::bigint, 'sales cannot delete') from x;
select ok((public.dashboard_metrics(now() - interval '7 days', now()) #>> '{tasks,upcoming_meetings}')::int >= 2, 'dashboard counts appointments');
reset role;

select * from finish();
rollback;
