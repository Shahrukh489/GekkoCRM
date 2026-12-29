-- Appointment titles: optional, kept when other fields change, logged when they change
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into public.leads (id, first_name, last_name, email) values ('62000000-0000-4000-8000-000000000001', 'Jane', 'Smith', 'title.jane@example.org');
insert into public.appointments (id, title, type, status, starts_at, ends_at, lead_id) values
  ('63000000-0000-4000-8000-000000000001', 'Pricing call', 'website_demo', 'confirmed', '2027-01-05 20:00Z', '2027-01-05 20:30Z', '62000000-0000-4000-8000-000000000001'),
  ('63000000-0000-4000-8000-000000000002', null, 'website_demo', 'completed', '2027-01-06 20:00Z', '2027-01-06 20:30Z', '62000000-0000-4000-8000-000000000001');

select is((select title from public.appointments where id = '63000000-0000-4000-8000-000000000001'), 'Pricing call', 'a typed title is saved');
select is((select title from public.appointments where id = '63000000-0000-4000-8000-000000000002'), null, 'a title is optional');
select is((select count(*) from public.activities where subject = 'Appointment created: Website Demo - Jane Smith'), 1::bigint, 'the log uses the default title');

update public.appointments set type = 'onboarding', status = 'canceled', starts_at = '2027-01-07 20:00Z', ends_at = '2027-01-07 20:30Z' where id = '63000000-0000-4000-8000-000000000001';
select is((select title from public.appointments where id = '63000000-0000-4000-8000-000000000001'), 'Pricing call', 'type, status and time changes keep the title');
select is((select count(*) from public.activities where subject = 'Appointment title changed'), 0::bigint, 'and do not log a title change');

update public.appointments set title = 'Contract review' where id = '63000000-0000-4000-8000-000000000001';
select is((select body from public.activities where subject = 'Appointment title changed'), 'From "Pricing call" to "Contract review"', 'a title change is logged, also when canceled');
select is((select count(*) from public.activities where subject like 'Appointment rescheduled%'), 1::bigint, 'and is not logged as rescheduling');
update public.appointments set title = null where id = '63000000-0000-4000-8000-000000000001';
select is((select count(*) from public.activities where body = 'From "Contract review" to "Onboarding - Jane Smith"'), 1::bigint, 'clearing returns to the default');
update public.appointments set title = 'Kickoff' where id = '63000000-0000-4000-8000-000000000002';
select is((select count(*) from public.activities where body = 'From "Website Demo - Jane Smith" to "Kickoff"'), 1::bigint, 'the old default is logged, also when completed');

select lives_ok($$update public.appointments set title = repeat('x', 100) where id = '63000000-0000-4000-8000-000000000002'$$, '100 characters fit');
select throws_ok($$update public.appointments set title = repeat('x', 101) where id = '63000000-0000-4000-8000-000000000002'$$, '23514', null, '101 do not');
select throws_ok($$update public.appointments set title = '  ' where id = '63000000-0000-4000-8000-000000000002'$$, '23514', null, 'spaces are not a title');

insert into public.invitations (email, role) values ('viewer3@test.local', 'viewer');
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000000', '10000000-0000-4000-8000-000000000006', 'authenticated', 'authenticated', 'viewer3@test.local', '{}');
set local role authenticated;
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000006","role":"authenticated"}';
with x as (update public.appointments set title = 'hacked' returning 1) select is(count(*), 0::bigint, 'viewers cannot change titles') from x;
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
select lives_ok($$update public.appointments set title = 'By sales' where id = '63000000-0000-4000-8000-000000000001'$$, 'sales can');
reset role;

select * from finish();
rollback;
