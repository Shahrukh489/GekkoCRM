-- GeckoAI CRM — Business logic: lead scoring, lead ingestion, merging, deal lifecycle,
-- recurring tasks, notifications, dashboard metrics and global search.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.normalize_phone(p text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p is null then null
    when length(regexp_replace(p, '\D', '', 'g')) = 11 and left(regexp_replace(p, '\D', '', 'g'), 1) = '1'
      then substr(regexp_replace(p, '\D', '', 'g'), 2)
    when length(regexp_replace(p, '\D', '', 'g')) < 7 then null
    else regexp_replace(p, '\D', '', 'g')
  end
$$;

create or replace function public.setting(p_key text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select value from public.app_settings where key = p_key
$$;

create or replace function public.lead_display_name(l public.leads)
returns text language sql immutable set search_path = '' as $$
  select coalesce(nullif(trim(concat_ws(' ', l.first_name, l.last_name)), ''), l.business_name, l.email::text, l.phone, 'Unnamed lead')
$$;

-- Send an in-app notification to every active user with at least p_min_role.
create or replace function public.notify_team(p_type text, p_title text, p_body text, p_link text, p_min_role text default 'sales')
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, type, title, body, link)
  select p.id, p_type, p_title, p_body, p_link
    from public.profiles p join public.roles r on r.key = p.role
   where p.is_active and r.rank >= (select rank from public.roles where key = p_min_role);
end $$;

-- ---------------------------------------------------------------------------
-- Lead scoring (weights live in app_settings.lead_scoring)
-- ---------------------------------------------------------------------------
create or replace function public.compute_lead_score(l public.leads)
returns int language plpgsql stable security definer set search_path = '' as $$
declare
  w            jsonb := coalesce(public.setting('lead_scoring'), '{}'::jsonb);
  score        int := 0;
  kw           record;
  svc_points   int := 0;
  activity_ct  int;
  last_touch   timestamptz;
  age          interval;
begin
  -- Service interest: best matching keyword
  if l.requested_service is not null then
    for kw in select key, value::int as pts from jsonb_each_text(coalesce(w -> 'service_keywords', '{}')) loop
      if lower(l.requested_service) ~ ('\m' || lower(kw.key) || '\M') then
        svc_points := greatest(svc_points, kw.pts);
      end if;
    end loop;
    score := score + svc_points;
  end if;

  -- Buying intent
  if l.phone is not null then score := score + coalesce((w #>> '{intent,has_phone}')::int, 0); end if;
  if l.business_name is not null then score := score + coalesce((w #>> '{intent,has_business_name}')::int, 0); end if;
  if l.website is not null then score := score + coalesce((w #>> '{intent,has_website}')::int, 0); end if;
  if length(coalesce(l.message, '')) >= coalesce((w #>> '{intent,message_min_length}')::int, 40) then
    score := score + coalesce((w #>> '{intent,detailed_message}')::int, 0);
  end if;
  if l.last_form_type is not null and coalesce(w #> '{intent,high_intent_forms}', '[]') ? l.last_form_type then
    score := score + coalesce((w #>> '{intent,high_intent_form}')::int, 0);
  end if;

  -- Budget
  if l.budget_range is not null or l.estimated_value_cents is not null then
    score := score + coalesce((w #>> '{budget,has_budget}')::int, 0);
  end if;
  if coalesce(l.estimated_value_cents, 0) >= coalesce((w #>> '{budget,high_value_cents}')::bigint, 9223372036854775807) then
    score := score + coalesce((w #>> '{budget,high_value}')::int, 0);
  end if;

  -- Engagement
  select count(*) into activity_ct from public.activities a where a.lead_id = l.id and a.type in ('call','email','meeting','sms','submission');
  score := score + least(activity_ct * coalesce((w #>> '{engagement,per_activity}')::int, 0),
                         coalesce((w #>> '{engagement,max}')::int, 0));
  if l.last_inbound_at is not null and l.last_contacted_at is not null and l.last_inbound_at > l.last_contacted_at then
    score := score + coalesce((w #>> '{engagement,inbound_reply}')::int, 0);
  end if;

  -- Recency
  last_touch := greatest(coalesce(l.last_inbound_at, l.created_at), coalesce(l.created_at, now()));
  age := now() - last_touch;
  score := score + case
    when age <= interval '1 day'   then coalesce((w #>> '{recency,within_1_day}')::int, 0)
    when age <= interval '7 days'  then coalesce((w #>> '{recency,within_7_days}')::int, 0)
    when age <= interval '30 days' then coalesce((w #>> '{recency,within_30_days}')::int, 0)
    else 0 end;

  return greatest(0, least(100, score));
end $$;

create or replace function public.leads_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare w jsonb := public.setting('lead_scoring');
begin
  new.phone_normalized := public.normalize_phone(new.phone);
  if new.email is not null then new.email := lower(trim(new.email::text)); end if;
  if tg_op = 'INSERT' and new.created_at is null then new.created_at := now(); end if;
  new.score := public.compute_lead_score(new);
  if not new.temperature_override then
    new.temperature := case
      when new.score >= coalesce((w #>> '{thresholds,hot}')::int, 60)  then 'hot'
      when new.score >= coalesce((w #>> '{thresholds,warm}')::int, 30) then 'warm'
      else 'cold' end;
  end if;
  return new;
end $$;

create trigger leads_before_write before insert or update on public.leads
  for each row execute function public.leads_before_write();

-- Re-score every live lead (recency decays). Scheduled by pg_cron in Phase 4; callable by admins.
create or replace function public.rescore_leads()
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not (public.is_backend() or public.is_admin()) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.leads set updated_at = updated_at where deleted_at is null and merged_into_id is null;
  get diagnostics n = row_count;
  return n;
end $$;

-- Activity on a lead touches last_activity_at (which re-scores the lead).
create or replace function public.activities_touch_parent()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.lead_id is not null then
    update public.leads
       set last_activity_at  = greatest(coalesce(last_activity_at, new.occurred_at), new.occurred_at),
           last_contacted_at = case when new.direction = 'outbound'
                                    then greatest(coalesce(last_contacted_at, new.occurred_at), new.occurred_at)
                                    else last_contacted_at end,
           last_inbound_at   = case when new.direction = 'inbound'
                                    then greatest(coalesce(last_inbound_at, new.occurred_at), new.occurred_at)
                                    else last_inbound_at end
     where id = new.lead_id;
  end if;
  return new;
end $$;

create trigger activities_touch_parent after insert on public.activities
  for each row execute function public.activities_touch_parent();

-- ---------------------------------------------------------------------------
-- Public lead ingestion (called only by the lead-submit Edge Function with the service role).
-- Atomic: idempotency, de-duplication, attribution, consent, activity, task, notifications.
-- ---------------------------------------------------------------------------
create or replace function public.ingest_lead_submission(p jsonb, p_ip_hash text default null, p_user_agent text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_key        text := nullif(p ->> 'idempotency_key', '');
  v_email      text := nullif(lower(trim(p ->> 'email')), '');
  v_phone_norm text := public.normalize_phone(p ->> 'phone');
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

  if v_email is null and v_phone_norm is null then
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
    if v_phone_norm is not null then
      select id into v_dup_of from public.leads
       where phone_normalized = v_phone_norm and merged_into_id is null and deleted_at is null
       order by created_at limit 1;
    end if;

    insert into public.leads (first_name, last_name, email, phone, business_name, website, industry,
                              requested_service, budget_range, estimated_value_cents, message, source,
                              last_form_type, last_inbound_at, possible_duplicate_of, owner_id, created_by)
    values (nullif(trim(p ->> 'first_name'), ''), nullif(trim(p ->> 'last_name'), ''), v_email,
            nullif(trim(p ->> 'phone'), ''), nullif(trim(p ->> 'business_name'), ''), nullif(trim(p ->> 'website'), ''),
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
      phone             = coalesce(phone, nullif(trim(p ->> 'phone'), '')),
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

-- Record a rejected submission (spam / validation) without creating a lead.
create or replace function public.log_rejected_submission(p jsonb, p_reason text, p_ip_hash text default null, p_user_agent text default null)
returns uuid language sql security definer set search_path = '' as $$
  insert into public.lead_submissions (status, reject_reason, form_name, form_type, source, landing_page, referrer,
                                       payload, ip_hash, user_agent)
  values ('rejected', left(p_reason, 200), left(p ->> 'form_name', 200), left(p ->> 'form_type', 50), 'website',
          left(p ->> 'landing_page', 2000), left(p ->> 'referrer', 2000),
          -- keep only non-content metadata for rejected payloads
          jsonb_build_object('keys', (select coalesce(jsonb_agg(k), '[]') from jsonb_object_keys(p) k)),
          p_ip_hash, left(p_user_agent, 512))
  returning id
$$;

-- Fixed-window rate limiter. Returns true when the request is allowed.
create or replace function public.hit_rate_limit(p_bucket text, p_max int, p_window_seconds int)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits int;
begin
  insert into public.rate_limits (bucket, window_start, hits) values (p_bucket, v_window, 1)
  on conflict (bucket, window_start) do update set hits = public.rate_limits.hits + 1
  returning hits into v_hits;
  -- opportunistic cleanup
  if random() < 0.01 then
    delete from public.rate_limits where window_start < now() - interval '1 day';
  end if;
  return v_hits <= p_max;
end $$;

-- ---------------------------------------------------------------------------
-- Duplicate merging
-- ---------------------------------------------------------------------------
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
    phone                 = coalesce(pr.phone, d.phone),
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

-- ---------------------------------------------------------------------------
-- Deal lifecycle: stage history, won/lost bookkeeping, Closed Won -> customer
-- ---------------------------------------------------------------------------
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

    insert into public.customers (name, email, phone, website_url, company_id, lead_id, owner_id,
                                  monthly_price_cents, onboarding_checklist, customer_since, created_by)
    values (coalesce(l.business_name, public.lead_display_name(l)), l.email, l.phone, l.website, l.company_id, l.id,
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

create or replace function public.deals_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare s public.pipeline_stages;
begin
  if new.lead_id is null and new.customer_id is null then
    raise exception 'A deal must be linked to a lead or a customer' using errcode = '23514';
  end if;

  if tg_op = 'INSERT' or new.stage_id is distinct from old.stage_id then
    select * into s from public.pipeline_stages where id = new.stage_id;
    new.stage_changed_at := now();

    if s.kind = 'lost' then
      if coalesce(trim(new.lost_reason), '') = '' then
        raise exception 'A lost reason is required to close a deal as lost' using errcode = '23514';
      end if;
      new.lost_at := now(); new.won_at := null;
    elsif s.kind = 'won' then
      new.won_at := now(); new.lost_at := null; new.lost_reason := null;
      if new.customer_id is null and new.lead_id is not null then
        new.customer_id := public.convert_lead_to_customer(new.lead_id, new.mrr_cents);
      end if;
    else
      new.won_at := null; new.lost_at := null;
    end if;
  end if;
  return new;
end $$;

create trigger deals_before_write before insert or update on public.deals
  for each row execute function public.deals_before_write();

create or replace function public.deals_after_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_from text; v_to text;
begin
  if tg_op = 'INSERT' or new.stage_id is distinct from old.stage_id then
    insert into public.deal_stage_history (deal_id, from_stage_id, to_stage_id, changed_by)
    values (new.id, case when tg_op = 'UPDATE' then old.stage_id end, new.stage_id, auth.uid());

    if tg_op = 'UPDATE' then
      select name into v_from from public.pipeline_stages where id = old.stage_id;
      select name into v_to   from public.pipeline_stages where id = new.stage_id;
      insert into public.activities (type, subject, metadata, deal_id, lead_id, customer_id)
      values ('stage_change', new.title || ': ' || v_from || ' → ' || v_to,
              jsonb_build_object('from', old.stage_id, 'to', new.stage_id, 'lost_reason', new.lost_reason),
              new.id, new.lead_id, new.customer_id);
    end if;
  end if;
  return new;
end $$;

create trigger deals_after_write after insert or update on public.deals
  for each row execute function public.deals_after_write();

-- ---------------------------------------------------------------------------
-- Tasks: completion bookkeeping and recurrence
-- ---------------------------------------------------------------------------
create or replace function public.tasks_before_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then
    new.completed_at := now();
  elsif new.status <> 'done' then
    new.completed_at := null;
  end if;
  return new;
end $$;

create trigger tasks_before_write before insert or update on public.tasks
  for each row execute function public.tasks_before_write();

create or replace function public.tasks_after_complete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'done' and old.status <> 'done' and new.recurrence is not null then
    insert into public.tasks (title, description, type, priority, due_at, recurrence, parent_task_id,
                              assignee_id, lead_id, deal_id, customer_id, source, created_by)
    values (new.title, new.description, new.type, new.priority,
            coalesce(new.due_at, now()) + case new.recurrence when 'daily' then interval '1 day'
                                                              when 'weekly' then interval '7 days'
                                                              else interval '1 month' end,
            new.recurrence, coalesce(new.parent_task_id, new.id), new.assignee_id, new.lead_id, new.deal_id,
            new.customer_id, new.source, new.created_by);
  end if;
  if new.lead_id is not null and new.status = 'done' and old.status <> 'done' and new.type in ('call','follow_up') then
    update public.leads set last_contacted_at = now() where id = new.lead_id;
  end if;
  return new;
end $$;

create trigger tasks_after_complete after update on public.tasks
  for each row execute function public.tasks_after_complete();

-- Notify an assignee when a task is assigned to them by someone else.
create or replace function public.tasks_notify_assignee()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.assignee_id is not null
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id)
     and new.assignee_id is distinct from auth.uid() then
    insert into public.notifications (user_id, type, title, body, link)
    values (new.assignee_id, 'task.assigned', 'Task assigned: ' || new.title, null, '/tasks?task=' || new.id);
  end if;
  return new;
end $$;

create trigger tasks_notify_assignee after insert or update of assignee_id on public.tasks
  for each row execute function public.tasks_notify_assignee();

-- ---------------------------------------------------------------------------
-- Dashboard metrics. Only real data; unavailable sources are reported as such.
-- ---------------------------------------------------------------------------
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
      count(*) filter (where type = 'meeting' and due_at >= now() and due_at < now() + interval '7 days') as upcoming_meetings,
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

-- ---------------------------------------------------------------------------
-- Global search (security invoker: RLS applies)
-- ---------------------------------------------------------------------------
create or replace function public.global_search(q text, max_results int default 20)
returns table (kind text, id uuid, title text, subtitle text)
language sql stable security invoker set search_path = '' as $$
  with term as (select '%' || replace(replace(replace(trim(q), '\', '\\'), '%', '\%'), '_', '\_') || '%' as t)
  (select 'lead', l.id, public.lead_display_name(l), concat_ws(' · ', l.business_name, l.email::text, l.status)
     from public.leads l, term
    where l.deleted_at is null and l.merged_into_id is null
      and (concat_ws(' ', l.first_name, l.last_name) ilike term.t or l.email::text ilike term.t
           or l.business_name ilike term.t or l.phone ilike term.t)
    order by l.created_at desc limit max_results)
  union all
  (select 'customer', c.id, c.name, concat_ws(' · ', c.email::text, c.status)
     from public.customers c, term
    where c.deleted_at is null and (c.name ilike term.t or c.email::text ilike term.t or c.website_url ilike term.t)
    order by c.created_at desc limit max_results)
  union all
  (select 'deal', d.id, d.title, s.name
     from public.deals d join public.pipeline_stages s on s.id = d.stage_id, term
    where d.deleted_at is null and d.title ilike term.t
    order by d.created_at desc limit max_results)
  union all
  (select 'task', t.id, t.title, t.status
     from public.tasks t, term
    where t.title ilike term.t and t.status in ('open','in_progress')
    order by t.due_at nulls last limit max_results)
$$;
