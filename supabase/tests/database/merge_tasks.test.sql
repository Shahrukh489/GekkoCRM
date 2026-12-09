-- Lead merging and recurring tasks
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into public.leads (id, first_name, email, tags) values ('40000000-0000-4000-8000-000000000001', 'Primary', 'primary@example.org', '{a}');
insert into public.leads (id, first_name, phone, business_name, tags) values ('40000000-0000-4000-8000-000000000002', 'Dup', '555-777-8888', 'Dup Biz', '{b}');
insert into public.notes (body, lead_id) values ('note on dup', '40000000-0000-4000-8000-000000000002');

select is(public.merge_leads('40000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002'),
          '40000000-0000-4000-8000-000000000001'::uuid, 'merge returns primary id');
select is((select business_name from public.leads where id = '40000000-0000-4000-8000-000000000001'), 'Dup Biz', 'blank fields filled from duplicate');
select is((select tags from public.leads where id = '40000000-0000-4000-8000-000000000001'), '{a,b}'::text[], 'tags combined');
select is((select count(*) from public.notes where lead_id = '40000000-0000-4000-8000-000000000001'), 1::bigint, 'notes moved to primary');
select isnt((select deleted_at from public.leads where id = '40000000-0000-4000-8000-000000000002'), null, 'duplicate archived, not deleted');

insert into public.tasks (id, title, recurrence, due_at) values ('50000000-0000-4000-8000-000000000001', 'Weekly report', 'weekly', '2026-01-05 15:00Z');
update public.tasks set status = 'done' where id = '50000000-0000-4000-8000-000000000001';
select is((select due_at from public.tasks where parent_task_id = '50000000-0000-4000-8000-000000000001'),
          '2026-01-12 15:00Z'::timestamptz, 'recurring task schedules next occurrence');
select isnt((select completed_at from public.tasks where id = '50000000-0000-4000-8000-000000000001'), null, 'completed_at set');

select * from finish();
rollback;
