-- Phone numbers. `phone` stays exactly as entered; the parsed parts sit beside it. Parsing is done with
-- libphonenumber by the callers (supabase/functions/_shared/phone.ts), never in SQL.
-- phone set + phone_e164 null = the number could not be confirmed ("Check number").
-- Existing rows are not converted here: see scripts/convert-phones.mjs.
do $$
declare t text;
begin
  foreach t in array array['leads','customers','companies','contacts'] loop
    execute format($f$alter table public.%I
      add column phone_e164    text check (phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
      add column phone_country text check (phone_country ~ '^[A-Z]{2}$'),
      add column phone_ext     text check (phone_ext ~ '^[0-9]{1,15}$')$f$, t);
  end loop;
  -- Digits of both forms, so any punctuation finds the same record.
  foreach t in array array['leads','customers'] loop
    execute format($f$alter table public.%I add column phone_search text generated always as
      (coalesce(phone_e164, '') || ' ' || regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g')) stored$f$, t);
  end loop;
end $$;
create index leads_phone_e164_idx on public.leads (phone_e164) where phone_e164 is not null;
comment on column public.leads.phone_normalized is 'Superseded by phone_e164; no longer used for matching.';

-- If a client changes only the original number, drop parsed values that no longer describe it.
create or replace function public.phone_before_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.phone is null or (tg_op = 'UPDATE' and new.phone is distinct from old.phone and new.phone_e164 = old.phone_e164
      and position(right(new.phone_e164, 7) in regexp_replace(new.phone, '[^0-9]', '', 'g')) = 0) then
    new.phone_e164 := null; new.phone_country := null; new.phone_ext := null;
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['leads','customers','companies','contacts'] loop
    execute format('create trigger phone_before_write before insert or update on public.%I for each row execute function public.phone_before_write()', t);
  end loop;
end $$;

-- Lead ingestion: a bad phone number never rejects a lead; duplicates match on E.164.
create or replace function public.ingest_lead_submission(p jsonb, p_ip_hash text default null, p_user_agent text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_key        text := nullif(p ->> 'idempotency_key', '');
  v_email      text := nullif(lower(trim(p ->> 'email')), '');
  v_phone      text := nullif(trim(p ->> 'phone'), '');
  -- Parsed by the caller (_shared/phone.ts). Anything malformed is ignored so it can never block a lead.
  v_e164       text := case when p ->> 'phone_e164' ~ '^\+[1-9][0-9]{6,14}$' then p ->> 'phone_e164' end;
  v_country    text := case when p ->> 'phone_country' ~ '^[A-Z]{2}$' then p ->> 'phone_country' end;
  v_ext        text := case when p ->> 'phone_ext' ~ '^[0-9]{1,15}$' then p ->> 'phone_ext' end;
  v_cfg        jsonb := coalesce(public.setting('lead_capture'), '{}'::jsonb);
  v_existing   public.lead_submissions;
  v_lead       public.leads;
  v_status     text;
  v_sub_id     uuid;
  v_touch_id   uuid;
  v_first_id   uuid;
  v_dup_of     uuid;
  v_attr       jsonb;
  v_consent    record;
  v_name       text;
begin
  -- 1. Idempotency: a retried request returns the original result.
  if v_key is not null then
    select * into v_existing from public.lead_submissions where idempotency_key = v_key;
    if found then
      return jsonb_build_object('status', 'replayed', 'lead_id', v_existing.lead_id, 'submission_id', v_existing.id);
    end if;
  end if;

  if v_email is null and v_phone is null then
    raise exception 'email or phone is required' using errcode = '22023';
  end if;

  -- 2. Duplicate detection: same email => same lead (lock row to serialise concurrent submits).
  if v_email is not null then
    select * into v_lead from public.leads
     where email = v_email::extensions.citext and merged_into_id is null
     for update;
  end if;

  if v_lead.id is null then
    -- Phone match with a different/missing email is only *flagged*, never auto-merged.
    if v_e164 is not null then
      select id into v_dup_of from public.leads
       where phone_e164 = v_e164 and merged_into_id is null and deleted_at is null
       order by created_at limit 1;
    end if;

    insert into public.leads (first_name, last_name, email, phone, phone_e164, phone_country, phone_ext, business_name, website, industry,
                              requested_service, budget_range, estimated_value_cents, message, source,
                              last_form_type, last_inbound_at, possible_duplicate_of, owner_id, created_by)
    values (nullif(trim(p ->> 'first_name'), ''), nullif(trim(p ->> 'last_name'), ''), v_email,
            v_phone, v_e164, v_country, v_ext, nullif(trim(p ->> 'business_name'), ''), nullif(trim(p ->> 'website'), ''),
            nullif(trim(p ->> 'industry'), ''), nullif(trim(p ->> 'requested_service'), ''),
            nullif(trim(p ->> 'budget'), ''), (p ->> 'estimated_value_cents')::bigint, nullif(trim(p ->> 'message'), ''),
            coalesce(nullif(p ->> 'source', ''), 'website'), nullif(p ->> 'form_type', ''), now(), v_dup_of,
            nullif(v_cfg ->> 'default_assignee_id', '')::uuid, null)
    on conflict (email) where email is not null and merged_into_id is null do nothing
    returning * into v_lead;

    if v_lead.id is null then
      -- Lost a race with a concurrent submission for the same email.
      select * into v_lead from public.leads where email = v_email::extensions.citext and merged_into_id is null for update;
      v_status := 'updated';
    else
      v_status := 'created';
    end if;
  else
    v_status := 'updated';
  end if;

  if v_status = 'updated' then
    -- Only fill blanks; never overwrite data the team has curated. Re-activate archived leads.
    update public.leads set
      first_name        = coalesce(first_name, nullif(trim(p ->> 'first_name'), '')),
      last_name         = coalesce(last_name, nullif(trim(p ->> 'last_name'), '')),
      phone             = coalesce(phone, v_phone),
      phone_e164        = case when phone is null then v_e164 else phone_e164 end,
      phone_country     = case when phone is null then v_country else phone_country end,
      phone_ext         = case when phone is null then v_ext else phone_ext end,
      business_name     = coalesce(business_name, nullif(trim(p ->> 'business_name'), '')),
      website           = coalesce(website, nullif(trim(p ->> 'website'), '')),
      industry          = coalesce(industry, nullif(trim(p ->> 'industry'), '')),
      requested_service = coalesce(nullif(trim(p ->> 'requested_service'), ''), requested_service),
      budget_range      = coalesce(nullif(trim(p ->> 'budget'), ''), budget_range),
      last_form_type    = coalesce(nullif(p ->> 'form_type', ''), last_form_type),
      last_inbound_at   = now(),
      deleted_at        = null
    where id = v_lead.id
    returning * into v_lead;
  end if;

  -- 3. Submission log
  insert into public.lead_submissions (lead_id, idempotency_key, status, form_name, form_type, source,
                                       landing_page, referrer, payload, ip_hash, user_agent)
  values (v_lead.id, v_key, v_status, p ->> 'form_name', p ->> 'form_type', coalesce(p ->> 'source', 'website'),
          p ->> 'landing_page', p ->> 'referrer', p - 'idempotency_key', p_ip_hash, left(p_user_agent, 512))
  returning id into v_sub_id;

  -- 4. Attribution: first touch is written once; last touch updates on every submission.
  if v_lead.first_touch_id is null then
    v_attr := coalesce(p #> '{attribution,first_touch}', p #> '{attribution,last_touch}', '{}'::jsonb);
    insert into public.attribution_events (lead_id, submission_id, touch, source, medium, campaign, content, term,
                                           gclid, gbraid, wbraid, fbclid, landing_page, referrer, occurred_at)
    values (v_lead.id, v_sub_id, 'first', v_attr ->> 'utm_source', v_attr ->> 'utm_medium', v_attr ->> 'utm_campaign',
            v_attr ->> 'utm_content', v_attr ->> 'utm_term', v_attr ->> 'gclid', v_attr ->> 'gbraid', v_attr ->> 'wbraid',
            v_attr ->> 'fbclid', coalesce(v_attr ->> 'landing_page', p ->> 'landing_page'),
            coalesce(v_attr ->> 'referrer', p ->> 'referrer'),
            coalesce((v_attr ->> 'timestamp')::timestamptz, now()))
    returning id into v_first_id;
  end if;

  v_attr := coalesce(p #> '{attribution,last_touch}', p #> '{attribution,first_touch}', '{}'::jsonb);
  insert into public.attribution_events (lead_id, submission_id, touch, source, medium, campaign, content, term,
                                         gclid, gbraid, wbraid, fbclid, landing_page, referrer, occurred_at)
  values (v_lead.id, v_sub_id, 'last', v_attr ->> 'utm_source', v_attr ->> 'utm_medium', v_attr ->> 'utm_campaign',
          v_attr ->> 'utm_content', v_attr ->> 'utm_term', v_attr ->> 'gclid', v_attr ->> 'gbraid', v_attr ->> 'wbraid',
          v_attr ->> 'fbclid', coalesce(v_attr ->> 'landing_page', p ->> 'landing_page'),
          coalesce(v_attr ->> 'referrer', p ->> 'referrer'),
          coalesce((v_attr ->> 'timestamp')::timestamptz, now()))
  returning id into v_touch_id;

  update public.leads set first_touch_id = coalesce(first_touch_id, v_first_id), last_touch_id = v_touch_id
   where id = v_lead.id returning * into v_lead;

  -- 5. Consent (only explicit booleans are recorded)
  for v_consent in select key, value from jsonb_each(coalesce(p -> 'consent', '{}'::jsonb))
                    where jsonb_typeof(value) = 'boolean'
                      and key in ('marketing_email','sms','phone','ad_user_data','ad_personalization','analytics','terms') loop
    insert into public.consent_records (lead_id, consent_type, granted, source, text_shown, ip_hash, created_by)
    values (v_lead.id, v_consent.key, v_consent.value::boolean, 'website', p ->> 'consent_text', p_ip_hash, null);
  end loop;

  -- 6. Timeline, follow-up task, notifications
  v_name := public.lead_display_name(v_lead);
  -- A lead with only a phone number is named by it, so use the formatted version.
  if v_name = v_phone then v_name := coalesce(nullif(p ->> 'phone_display', ''), v_name); end if;
  insert into public.activities (type, direction, subject, body, metadata, lead_id, actor_id)
  values ('submission', 'inbound',
          coalesce(nullif(p ->> 'form_name', ''), 'Website form') || ' submitted',
          nullif(trim(p ->> 'message'), ''),
          jsonb_build_object('submission_id', v_sub_id, 'form_type', p ->> 'form_type', 'landing_page', p ->> 'landing_page'),
          v_lead.id, null);

  if not exists (select 1 from public.tasks where lead_id = v_lead.id and type = 'follow_up' and status in ('open','in_progress')) then
    insert into public.tasks (title, type, priority, due_at, assignee_id, lead_id, source, created_by)
    values ('Follow up with ' || v_name, 'follow_up',
            case when v_lead.temperature = 'hot' then 'urgent' else 'high' end,
            now() + make_interval(mins => coalesce((v_cfg ->> 'follow_up_due_minutes')::int, 15)),
            v_lead.owner_id, v_lead.id, 'system', null);
  end if;

  perform public.notify_team('lead.' || v_status,
    case when v_status = 'created' then 'New lead: ' else 'Lead re-submitted: ' end || v_name,
    concat_ws(' · ', v_lead.requested_service, v_lead.business_name, p ->> 'form_name'),
    '/leads/' || v_lead.id);

  return jsonb_build_object('status', v_status, 'lead_id', v_lead.id, 'submission_id', v_sub_id,
                            'name', v_name, 'email', v_lead.email, 'temperature', v_lead.temperature,
                            'possible_duplicate_of', v_lead.possible_duplicate_of);
end $$;

-- Merging and conversion carry the parsed number along.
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
  return v_customer;
end $$;

-- Global search: match numbers by digits and return them for display. The return type changes, so recreate it.
drop function public.global_search(text, int);
create function public.global_search(q text, max_results int default 20)
returns table (kind text, id uuid, title text, subtitle text,
               phone text, phone_e164 text, phone_country text, phone_ext text)
language sql stable security invoker set search_path = '' as $$
  with term as (select '%' || replace(replace(replace(trim(q), '\', '\\'), '%', '\%'), '_', '\_') || '%' as t,
    -- A phone number matches by its digits, however it is punctuated.
    case when q ~* '^[0-9\s()+./-]+((ext|x).*)?$' and length(d.digits) >= 3 then '%' || d.digits || '%' end as p
    from (select ltrim(regexp_replace(regexp_replace(q, '(ext|x).*$', '', 'i'), '\D', '', 'g'), '0') as digits) d)
  (select 'lead', l.id, public.lead_display_name(l), concat_ws(' · ', l.business_name, l.email::text, l.status),
          l.phone, l.phone_e164, l.phone_country, l.phone_ext
     from public.leads l, term
    where l.deleted_at is null and l.merged_into_id is null
      and (concat_ws(' ', l.first_name, l.last_name) ilike term.t or l.email::text ilike term.t
           or l.business_name ilike term.t or l.phone ilike term.t or l.phone_search like term.p)
    order by l.created_at desc limit max_results)
  union all
  (select 'customer', c.id, c.name, concat_ws(' · ', c.email::text, c.status),
          c.phone, c.phone_e164, c.phone_country, c.phone_ext
     from public.customers c, term
    where c.deleted_at is null and (c.name ilike term.t or c.email::text ilike term.t or c.website_url ilike term.t
           or c.phone_search like term.p)
    order by c.created_at desc limit max_results)
  union all
  (select 'deal', d.id, d.title, s.name, null, null, null, null
     from public.deals d join public.pipeline_stages s on s.id = d.stage_id, term
    where d.deleted_at is null and d.title ilike term.t
    order by d.created_at desc limit max_results)
  union all
  (select 'task', t.id, t.title, t.status, null, null, null, null
     from public.tasks t, term
    where t.title ilike term.t and t.status in ('open','in_progress')
    order by t.due_at nulls last limit max_results)
$$;
revoke execute on function public.global_search(text, int) from public, anon;
grant execute on function public.global_search(text, int) to authenticated, service_role;
