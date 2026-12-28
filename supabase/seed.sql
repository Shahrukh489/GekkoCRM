-- DEVELOPMENT SAMPLE DATA ONLY.
-- Loaded by `supabase db reset` against the LOCAL stack. Never run against production.
-- Login: owner@geckoai.local / DevPassword123!

do $$
declare
  v_owner uuid := '00000000-0000-4000-8000-000000000001';
  v_sales uuid := '00000000-0000-4000-8000-000000000002';
  v_stage record;
  v_lead uuid;
  v_cust uuid;
  i int;
  v_first text[] := array['Maria','James','Aisha','Daniel','Priya','Carlos','Emily','Omar','Grace','Liam','Sofia','Noah','Hannah','Ethan','Zara','Lucas','Chloe','Mateo','Nina','Ryan'];
  v_last  text[] := array['Lopez','Carter','Khan','Nguyen','Patel','Rivera','Brooks','Haddad','Kim','Walsh','Rossi','Bennett','Fischer','Murphy','Ali','Silva','Dubois','Garcia','Ivanova','Cole'];
  v_biz   text[] := array['Bright Smile Dental','Carter Roofing','Khan Law Group','Pho Saigon','Patel Accounting','Rivera Landscaping','Brooks Yoga Studio','Haddad Auto Repair','Kim Realty','Walsh Plumbing','Rossi Pizzeria','Bennett Fitness','Fischer HVAC','Murphy Insurance','Ali Barbershop','Silva Cleaning Co','Dubois Bakery','Garcia Electric','Ivanova Spa','Cole Construction'];
  v_svc   text[] := array['Website development','Website management subscription','AI automation','Website redesign','AI chatbot automation'];
  v_src   text[] := array['website','website','website','google_ads','meta','referral','manual'];
  v_forms text[] := array['contact','demo','consultation','quote','service'];
begin
  -- Users (handle_new_user trigger: first account becomes owner; second is invited as sales)
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', v_owner, 'authenticated', 'authenticated', 'owner@geckoai.local',
          extensions.crypt('DevPassword123!', extensions.gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}', '{"full_name":"Dev Owner"}', now(), now(), '', '', '', '');

  insert into public.invitations (email, role, invited_by) values ('sales@geckoai.local', 'sales', v_owner);
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', v_sales, 'authenticated', 'authenticated', 'sales@geckoai.local',
          extensions.crypt('DevPassword123!', extensions.gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}', '{"full_name":"Sam Sales"}', now(), now(), '', '', '', '');

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  select gen_random_uuid(), u.id, u.id::text, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
         'email', now(), now(), now()
    from auth.users u where u.id in (v_owner, v_sales);

  -- Products (editable in Settings → Products)
  insert into public.products (name, description, kind, unit_amount_cents, billing_interval) values
    ('Website Build — Starter',   '5-page responsive website',               'one_time',     150000, null),
    ('Website Build — Growth',    'Up to 15 pages, CMS, SEO foundations',    'one_time',     350000, null),
    ('Website Care Plan',         'Hosting, updates, backups, small edits',  'subscription',  14900, 'month'),
    ('Website Care Plan (Annual)','Care plan billed yearly',                 'subscription', 149000, 'year'),
    ('AI Automation Setup',       'Workflow automation implementation',      'setup_fee',     99000, null),
    ('AI Automation Retainer',    'Monitoring and iteration of automations', 'subscription',  49900, 'month');

  -- Leads spread over the last 60 days
  for i in 1..20 loop
    insert into public.leads (first_name, last_name, email, phone, phone_e164, phone_country, business_name, website, requested_service,
                              budget_range, estimated_value_cents, message, source, last_form_type, status,
                              owner_id, created_at, last_inbound_at, tags, created_by)
    values (v_first[i], v_last[i], lower(v_first[i] || '.' || v_last[i] || '@example.com'),
            '212-555-01' || lpad(i::text, 2, '0'), '+121255501' || lpad(i::text, 2, '0'), 'US',
            v_biz[i], case when i % 3 = 0 then null else 'https://' || lower(replace(v_biz[i], ' ', '')) || '.com' end,
            v_svc[1 + i % 5], case when i % 2 = 0 then '$2,000 – $5,000' else null end,
            case when i % 2 = 0 then 350000 else null end,
            case when i % 3 = 0 then 'Looking to modernize our website and add online booking for customers.' else 'Interested, please call.' end,
            v_src[1 + i % 7], v_forms[1 + i % 5],
            (array['new','new','attempted_contact','contacted','qualified','unqualified','new'])[1 + i % 7],
            case when i % 2 = 0 then v_owner else v_sales end,
            now() - make_interval(days => (i * 3) % 60, hours => i),
            now() - make_interval(days => (i * 3) % 60, hours => i),
            case when i % 4 = 0 then array['priority'] else '{}' end,
            v_owner)
    returning id into v_lead;

    insert into public.attribution_events (lead_id, touch, source, medium, campaign, landing_page, occurred_at)
    values (v_lead, 'first',
            case v_src[1 + i % 7] when 'google_ads' then 'google' when 'meta' then 'facebook' else null end,
            case v_src[1 + i % 7] when 'google_ads' then 'cpc' when 'meta' then 'paid_social' else null end,
            case when v_src[1 + i % 7] in ('google_ads','meta') then 'winter-websites' end,
            'https://geckoai.com/contact', now() - make_interval(days => (i * 3) % 60));

    if i <= 12 then
      select id into v_stage from public.pipeline_stages where position = 1 + (i % 9);
      insert into public.deals (title, lead_id, stage_id, value_cents, mrr_cents, expected_close_date, owner_id, next_action, position)
      values (v_biz[i] || ' — ' || v_svc[1 + i % 5], v_lead, v_stage.id,
              (array[150000, 350000, 0, 99000])[1 + i % 4], (array[14900, 0, 49900, 14900])[1 + i % 4],
              current_date + (i * 4), case when i % 2 = 0 then v_owner else v_sales end,
              (array['Send proposal','Schedule demo','Call back','Follow up on quote'])[1 + i % 4], i);
    end if;
  end loop;

  -- Two won deals => customers are created by the Closed Won trigger
  update public.deals set stage_id = (select id from public.pipeline_stages where kind = 'won')
   where id in (select id from public.deals order by position limit 2);
  update public.customers set status = 'active', project_status = 'development', next_billing_date = current_date + 12;

  -- Tasks
  insert into public.tasks (title, type, priority, due_at, assignee_id, source, created_by) values
    ('Weekly pipeline review', 'other', 'medium', date_trunc('day', now()) + interval '16 hours', v_owner, 'manual', v_owner),
    ('Call back Rivera Landscaping', 'call', 'high', now() - interval '1 day', v_sales, 'manual', v_owner),
    ('Discovery call — Kim Realty', 'meeting', 'high', now() + interval '2 days', v_owner, 'manual', v_owner);
end $$;
