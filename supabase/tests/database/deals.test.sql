-- Deal lifecycle: stage history, lost reason, Closed Won -> customer without duplicates
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into public.leads (id, first_name, email, business_name) values
  ('20000000-0000-4000-8000-000000000001', 'Won', 'won.lead@example.org', 'Won Biz');
insert into public.deals (id, title, lead_id, stage_id, value_cents, mrr_cents) values
  ('30000000-0000-4000-8000-000000000001', 'Website', '20000000-0000-4000-8000-000000000001',
   (select id from public.pipeline_stages where position = 1), 150000, 14900),
  ('30000000-0000-4000-8000-000000000002', 'Care plan upsell', '20000000-0000-4000-8000-000000000001',
   (select id from public.pipeline_stages where position = 1), 0, 4900);

select is((select count(*) from public.deal_stage_history where deal_id = '30000000-0000-4000-8000-000000000001'), 1::bigint, 'creation recorded in stage history');

select throws_ok($$update public.deals set stage_id = (select id from public.pipeline_stages where kind = 'lost')
                   where id = '30000000-0000-4000-8000-000000000001'$$, '23514', null, 'closing lost requires a reason');

update public.deals set stage_id = (select id from public.pipeline_stages where kind = 'won') where id = '30000000-0000-4000-8000-000000000001';
select isnt((select customer_id from public.deals where id = '30000000-0000-4000-8000-000000000001'), null, 'won deal is linked to a customer');
select is((select status from public.leads where id = '20000000-0000-4000-8000-000000000001'), 'converted', 'lead marked converted');
select is((select status from public.customers where lead_id = '20000000-0000-4000-8000-000000000001'), 'pending_payment',
          'new customer awaits payment (not counted as revenue)');

update public.deals set stage_id = (select id from public.pipeline_stages where kind = 'won') where id = '30000000-0000-4000-8000-000000000002';
select is((select count(*) from public.customers where email = 'won.lead@example.org'), 1::bigint, 'second won deal does not duplicate the customer');
select is((select count(distinct customer_id) from public.deals where lead_id = '20000000-0000-4000-8000-000000000001'), 1::bigint, 'both deals share the customer');
select is((select count(*) from public.deal_stage_history where deal_id = '30000000-0000-4000-8000-000000000001'), 2::bigint, 'stage change recorded');
select is((select count(*) from public.tasks t join public.customers c on c.id = t.customer_id where c.email = 'won.lead@example.org' and t.type = 'onboarding'),
          1::bigint, 'one onboarding task created');

select * from finish();
rollback;
