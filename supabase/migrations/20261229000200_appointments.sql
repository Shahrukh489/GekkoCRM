-- Appointments with leads and customers, shown on the Calendar page.
create table public.appointments (
  id                 uuid primary key default gen_random_uuid(),
  title              text not null check (length(trim(title)) > 0),
  type               text not null default 'other'
                     check (type in ('website_demo','ai_voice_demo','gekkosuite_demo','follow_up_call','onboarding','other')),
  status             text not null default 'confirmed'
                     check (status in ('requested','confirmed','completed','canceled','no_show')),
  starts_at          timestamptz not null,
  ends_at            timestamptz not null,
  customer_timezone  text check (customer_timezone ~ '^[A-Za-z0-9_+/-]{1,64}$'),
  assignee_id        uuid references public.profiles (id) on delete set null,
  location           text,   -- address, phone number or meeting link
  notes              text,
  lead_id            uuid references public.leads (id) on delete cascade,
  customer_id        uuid references public.customers (id) on delete cascade,
  deal_id            uuid references public.deals (id) on delete set null,
  created_by         uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (ends_at > starts_at),
  check (lead_id is not null or customer_id is not null)
);
create index appointments_time_idx on public.appointments (starts_at, ends_at);
create index appointments_assignee_idx on public.appointments (assignee_id, starts_at);
create index appointments_lead_idx on public.appointments (lead_id);
create index appointments_customer_idx on public.appointments (customer_id);
create index appointments_deal_idx on public.appointments (deal_id);

create trigger appointments_updated_at before update on public.appointments for each row execute function public.set_updated_at();
create trigger audit_appointments after insert or update or delete on public.appointments for each row execute function public.audit_trigger();

-- Same access as tasks: staff read, sales and above write, admins delete.
alter table public.appointments enable row level security;
revoke all on public.appointments from anon;
create policy appointments_select on public.appointments for select to authenticated using (public.is_staff());
create policy appointments_insert on public.appointments for insert to authenticated with check (public.can_write());
create policy appointments_update on public.appointments for update to authenticated using (public.can_write()) with check (public.can_write());
create policy appointments_delete on public.appointments for delete to authenticated using (public.is_admin());

-- An appointment with a converted lead belongs to the customer too.
create or replace function public.appointments_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.customer_id is null and new.lead_id is not null then
    select converted_customer_id into new.customer_id from public.leads where id = new.lead_id;
  end if;
  return new;
end $$;
create trigger appointments_before_write before insert or update of lead_id on public.appointments
  for each row execute function public.appointments_before_write();

-- Activity & notes. A separate type, so appointments do not add to the lead score as contact made.
-- Times are written in UTC; the timeline shows them in each user's time zone.
alter table public.activities drop constraint activities_type_check;
alter table public.activities add constraint activities_type_check check (type in ('note','call','email','meeting','sms',
  'submission','status_change','stage_change','task','merge','conversion','system','appointment'));

create or replace function public.appointments_log_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  fmt     constant text := 'YYYY-MM-DD"T"HH24:MI:SS"Z"';
  v_start text := to_char(new.starts_at at time zone 'UTC', fmt);
begin
  if tg_op = 'INSERT' then
    insert into public.activities (type, subject, body, metadata, lead_id, customer_id, deal_id)
    values ('appointment', 'Appointment created: ' || new.title, v_start, jsonb_build_object('appointment_id', new.id),
            new.lead_id, new.customer_id, new.deal_id);
    return new;
  end if;
  if new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at then
    insert into public.activities (type, subject, body, metadata, lead_id, customer_id, deal_id)
    values ('appointment', 'Appointment rescheduled: ' || new.title,
            'From ' || to_char(old.starts_at at time zone 'UTC', fmt) || ' to ' || v_start,
            jsonb_build_object('appointment_id', new.id), new.lead_id, new.customer_id, new.deal_id);
  end if;
  if new.status is distinct from old.status and new.status in ('completed', 'canceled') then
    insert into public.activities (type, subject, body, metadata, lead_id, customer_id, deal_id)
    values ('appointment', 'Appointment ' || new.status || ': ' || new.title, v_start,
            jsonb_build_object('appointment_id', new.id), new.lead_id, new.customer_id, new.deal_id);
  end if;
  return new;
end $$;
create trigger appointments_log_activity after insert or update on public.appointments
  for each row execute function public.appointments_log_activity();

-- Merging and converting keep appointments attached.
create or replace function public.merge_leads(p_primary uuid, p_duplicate uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  d public.leads;
  pr public.leads;
begin
  if not (public.is_backend() or public.can_write()) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_primary = p_duplicate then
    raise exception 'Cannot merge a lead into itself' using errcode = '22023';
  end if;

  select * into pr from public.leads where id = p_primary and merged_into_id is null for update;
  select * into d  from public.leads where id = p_duplicate and merged_into_id is null for update;
  if pr.id is null or d.id is null then
    raise exception 'Both leads must exist and not already be merged' using errcode = 'P0002';
  end if;

  -- Retire the duplicate first so its email no longer occupies the unique index.
  update public.leads set merged_into_id = pr.id, deleted_at = now() where id = d.id;

  update public.leads set
    first_name            = coalesce(pr.first_name, d.first_name),
    last_name             = coalesce(pr.last_name, d.last_name),
    email                 = coalesce(pr.email, d.email),
    -- The number and its parsed parts always move together.
    phone                 = case when pr.phone is null then d.phone else pr.phone end,
    phone_e164            = case when pr.phone is null then d.phone_e164 else pr.phone_e164 end,
    phone_country         = case when pr.phone is null then d.phone_country else pr.phone_country end,
    phone_ext             = case when pr.phone is null then d.phone_ext else pr.phone_ext end,
    business_name         = coalesce(pr.business_name, d.business_name),
    website               = coalesce(pr.website, d.website),
    industry              = coalesce(pr.industry, d.industry),
    requested_service     = coalesce(pr.requested_service, d.requested_service),
    budget_range          = coalesce(pr.budget_range, d.budget_range),
    estimated_value_cents = coalesce(pr.estimated_value_cents, d.estimated_value_cents),
    message               = coalesce(pr.message, d.message),
    owner_id              = coalesce(pr.owner_id, d.owner_id),
    company_id            = coalesce(pr.company_id, d.company_id),
    tags                  = (select coalesce(array_agg(distinct t), '{}') from unnest(pr.tags || d.tags) t),
    custom_fields         = d.custom_fields || pr.custom_fields,
    first_touch_id        = case when d.created_at < pr.created_at and d.first_touch_id is not null
                                 then d.first_touch_id else coalesce(pr.first_touch_id, d.first_touch_id) end,
    last_touch_id         = coalesce(pr.last_touch_id, d.last_touch_id),
    created_at            = least(pr.created_at, d.created_at),
    possible_duplicate_of = case when pr.possible_duplicate_of = d.id then null else pr.possible_duplicate_of end
  where id = pr.id;

  update public.lead_submissions   set lead_id = pr.id where lead_id = d.id;
  update public.attribution_events set lead_id = pr.id where lead_id = d.id;
  update public.consent_records    set lead_id = pr.id where lead_id = d.id;
  update public.activities         set lead_id = pr.id where lead_id = d.id;
  update public.notes              set lead_id = pr.id where lead_id = d.id;
  update public.tasks              set lead_id = pr.id where lead_id = d.id;
  update public.deals              set lead_id = pr.id where lead_id = d.id;
  update public.appointments       set lead_id = pr.id where lead_id = d.id;
  update public.leads              set possible_duplicate_of = null where possible_duplicate_of = d.id;

  insert into public.activities (type, subject, metadata, lead_id)
  values ('merge', 'Merged duplicate lead ' || public.lead_display_name(d), jsonb_build_object('merged_lead_id', d.id), pr.id);

  return pr.id;
end $$;

create or replace function public.convert_lead_to_customer(p_lead_id uuid, p_mrr_cents bigint default 0)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  l public.leads;
  v_customer uuid;
  v_checklist jsonb;
begin
  if not (public.is_backend() or public.can_write()) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  select * into l from public.leads where id = p_lead_id for update;
  if l.id is null then raise exception 'Lead not found' using errcode = 'P0002'; end if;

  -- Reuse an existing customer: explicit link > customer created from this lead > same email.
  v_customer := l.converted_customer_id;
  if v_customer is null then
    select id into v_customer from public.customers where lead_id = l.id and deleted_at is null;
  end if;
  if v_customer is null and l.email is not null then
    select id into v_customer from public.customers where email = l.email and deleted_at is null;
  end if;

  if v_customer is null then
    select coalesce(jsonb_agg(jsonb_build_object('label', x, 'done', false)), '[]'::jsonb) into v_checklist
      from jsonb_array_elements_text(coalesce(public.setting('onboarding_checklist'), '[]')) x;

    insert into public.customers (name, email, phone, phone_e164, phone_country, phone_ext, website_url, company_id, lead_id, owner_id,
                                  monthly_price_cents, onboarding_checklist, customer_since, created_by)
    values (coalesce(l.business_name, public.lead_display_name(l)), l.email, l.phone, l.phone_e164, l.phone_country, l.phone_ext, l.website, l.company_id, l.id,
            l.owner_id, coalesce(p_mrr_cents, 0), v_checklist, current_date, auth.uid())
    returning id into v_customer;

    insert into public.tasks (title, type, priority, due_at, assignee_id, customer_id, source)
    values ('Kick off onboarding for ' || coalesce(l.business_name, public.lead_display_name(l)),
            'onboarding', 'high', now() + interval '1 day', l.owner_id, v_customer, 'system');

    insert into public.activities (type, subject, customer_id, lead_id)
    values ('conversion', 'Became a customer', v_customer, l.id);

    perform public.notify_team('customer.created', 'New customer: ' || coalesce(l.business_name, public.lead_display_name(l)),
                               null, '/customers/' || v_customer);
  end if;

  update public.leads set status = 'converted', converted_customer_id = v_customer where id = l.id;
  update public.appointments set customer_id = v_customer where lead_id = l.id and customer_id is null;
  return v_customer;
end $$;

-- The dashboard's upcoming appointments include the calendar.
create or replace function public.dashboard_metrics(p_from timestamptz, p_to timestamptz, p_tz text default 'UTC')
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_len        interval := p_to - p_from;
  v_prev_from  timestamptz := p_from - (p_to - p_from);
  v_today      timestamptz := date_trunc('day', now() at time zone p_tz) at time zone p_tz;
  v_week       timestamptz := date_trunc('week', now() at time zone p_tz) at time zone p_tz;
  v_month      timestamptz := date_trunc('month', now() at time zone p_tz) at time zone p_tz;
  r            jsonb;
begin
  if not public.is_staff() then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_to <= p_from then
    raise exception 'Invalid date range' using errcode = '22023';
  end if;

  with live_leads as (
    select * from public.leads where merged_into_id is null and deleted_at is null
  ), period as (
    select
      count(*) filter (where created_at >= p_from and created_at < p_to) as cur_leads,
      count(*) filter (where created_at >= v_prev_from and created_at < p_from) as prev_leads,
      count(*) filter (where created_at >= p_from and created_at < p_to and status in ('qualified','converted')) as cur_qualified,
      count(*) filter (where created_at >= v_prev_from and created_at < p_from and status in ('qualified','converted')) as prev_qualified,
      count(*) filter (where created_at >= p_from and created_at < p_to and status = 'converted') as cur_converted,
      count(*) filter (where created_at >= v_prev_from and created_at < p_from and status = 'converted') as prev_converted,
      count(*) as total_leads,
      count(*) filter (where created_at >= v_today) as today,
      count(*) filter (where created_at >= v_week) as this_week,
      count(*) filter (where created_at >= v_month) as this_month,
      count(*) filter (where temperature = 'hot' and status not in ('converted','unqualified')) as hot_open
    from live_leads
  ), pipe as (
    select
      coalesce(sum(d.value_cents + d.mrr_cents * 12), 0) as pipeline_value,
      coalesce(sum(round((d.value_cents + d.mrr_cents * 12) * coalesce(d.probability, s.probability) / 100.0)), 0) as weighted_value,
      count(*) as open_deals
    from public.deals d join public.pipeline_stages s on s.id = d.stage_id
    where d.deleted_at is null and s.kind = 'open'
  ), won as (
    select
      count(*) filter (where won_at >= p_from and won_at < p_to) as cur_won,
      count(*) filter (where won_at >= v_prev_from and won_at < p_from) as prev_won,
      coalesce(sum(value_cents) filter (where won_at >= p_from and won_at < p_to), 0) as cur_won_value,
      coalesce(sum(mrr_cents) filter (where won_at >= p_from and won_at < p_to), 0) as cur_won_mrr
    from public.deals where deleted_at is null
  ), cust as (
    select
      count(*) filter (where status = 'active') as active,
      coalesce(sum(monthly_price_cents) filter (where status = 'active'), 0) as contracted_mrr,
      count(*) filter (where churned_at >= p_from and churned_at < p_to) as cur_churned,
      count(*) filter (where churned_at >= v_prev_from and churned_at < p_from) as prev_churned
    from public.customers where deleted_at is null
  ), tsk as (
    select
      count(*) filter (where due_at < now()) as overdue,
      count(*) filter (where type = 'meeting' and due_at >= now() and due_at < now() + interval '7 days')
        + (select count(*) from public.appointments a where a.status in ('requested','confirmed')
            and a.starts_at >= now() and a.starts_at < now() + interval '7 days') as upcoming_meetings,
      count(*) filter (where due_at >= v_today and due_at < v_today + interval '1 day') as due_today
    from public.tasks where status in ('open','in_progress')
  ), by_source as (
    select coalesce(jsonb_agg(jsonb_build_object('source', source, 'count', n) order by n desc), '[]'::jsonb) as v
    from (select source, count(*) n from live_leads where created_at >= p_from and created_at < p_to group by source) x
  ), by_day as (
    select coalesce(jsonb_agg(jsonb_build_object('day', day, 'count', n) order by day), '[]'::jsonb) as v
    from (
      select to_char(g.day, 'YYYY-MM-DD') as day,
             (select count(*) from live_leads l
               where (l.created_at at time zone p_tz)::date = g.day::date) as n
      from generate_series((p_from at time zone p_tz)::date, ((p_to - interval '1 second') at time zone p_tz)::date, interval '1 day') g(day)
    ) x
  )
  select jsonb_build_object(
    'range', jsonb_build_object('from', p_from, 'to', p_to, 'previous_from', v_prev_from, 'previous_to', p_from),
    'leads', jsonb_build_object(
      'total', p1.total_leads, 'today', p1.today, 'this_week', p1.this_week, 'this_month', p1.this_month,
      'in_period', p1.cur_leads, 'previous', p1.prev_leads,
      'qualified', p1.cur_qualified, 'qualified_previous', p1.prev_qualified,
      'converted', p1.cur_converted, 'converted_previous', p1.prev_converted,
      'conversion_rate', case when p1.cur_leads > 0 then round(p1.cur_converted::numeric / p1.cur_leads, 4) end,
      'conversion_rate_previous', case when p1.prev_leads > 0 then round(p1.prev_converted::numeric / p1.prev_leads, 4) end,
      'hot_open', p1.hot_open,
      'by_source', bs.v, 'by_day', bd.v),
    'pipeline', jsonb_build_object('value_cents', pp.pipeline_value, 'weighted_value_cents', pp.weighted_value,
                                   'open_deals', pp.open_deals, 'won', w.cur_won, 'won_previous', w.prev_won,
                                   'won_value_cents', w.cur_won_value, 'won_mrr_cents', w.cur_won_mrr),
    'customers', jsonb_build_object('active', c.active, 'contracted_mrr_cents', c.contracted_mrr,
                                    'contracted_arr_cents', c.contracted_mrr * 12,
                                    'churned', c.cur_churned, 'churned_previous', c.prev_churned),
    'tasks', jsonb_build_object('overdue', t.overdue, 'upcoming_meetings', t.upcoming_meetings, 'due_today', t.due_today),
    -- Not yet connected: reported explicitly instead of fabricated.
    'revenue',   jsonb_build_object('available', false, 'reason', 'Stripe is not connected (Phase 2)'),
    'marketing', jsonb_build_object('available', false, 'reason', 'Ad spend is not recorded yet (Phase 3)')
  ) into r
  from period p1, pipe pp, won w, cust c, tsk t, by_source bs, by_day bd;

  return r;
end $$;
