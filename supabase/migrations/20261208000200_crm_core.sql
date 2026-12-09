-- GeckoAI CRM — Core CRM tables: companies, contacts, leads, submissions, attribution,
-- consent, customers, products, pipeline, deals, activities, notes, tasks, notifications.

-- ---------------------------------------------------------------------------
-- Companies & contacts
-- ---------------------------------------------------------------------------
create table public.companies (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) > 0),
  website     text,
  industry    text,
  phone       text,
  address     text,
  created_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  deleted_at  timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index companies_name_trgm on public.companies using gin (name extensions.gin_trgm_ops);

create table public.contacts (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid references public.companies (id) on delete set null,
  first_name  text,
  last_name   text,
  email       extensions.citext,
  phone       text,
  title       text,
  created_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  deleted_at  timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index contacts_company_idx on public.contacts (company_id);
create index contacts_email_idx on public.contacts (email);

-- ---------------------------------------------------------------------------
-- Leads
-- ---------------------------------------------------------------------------
create table public.leads (
  id                      uuid primary key default gen_random_uuid(),
  first_name              text,
  last_name               text,
  email                   extensions.citext check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone                   text,
  phone_normalized        text,
  business_name           text,
  website                 text,
  industry                text,
  requested_service       text,
  budget_range            text,
  estimated_value_cents   bigint check (estimated_value_cents is null or estimated_value_cents >= 0),
  message                 text,
  source                  text not null default 'manual',  -- website | meta | google_ads | referral | manual | import | other
  last_form_type          text,                             -- contact | demo | consultation | quote | service | landing | booking
  status                  text not null default 'new'
                          check (status in ('new','attempted_contact','contacted','qualified','unqualified','converted')),
  score                   int  not null default 0 check (score between 0 and 100),
  temperature             text not null default 'cold' check (temperature in ('hot','warm','cold')),
  temperature_override    boolean not null default false,
  tags                    text[] not null default '{}',
  custom_fields           jsonb not null default '{}'::jsonb,
  owner_id                uuid references public.profiles (id) on delete set null,
  company_id              uuid references public.companies (id) on delete set null,
  contact_id              uuid references public.contacts (id) on delete set null,
  follow_up_at            timestamptz,
  last_contacted_at       timestamptz,
  last_inbound_at         timestamptz,
  last_activity_at        timestamptz,
  first_touch_id          uuid,
  last_touch_id           uuid,
  possible_duplicate_of   uuid references public.leads (id) on delete set null,
  merged_into_id          uuid references public.leads (id) on delete set null,
  converted_customer_id   uuid,
  created_by              uuid references public.profiles (id) on delete set null default auth.uid(),
  deleted_at              timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  check (email is not null or phone is not null or first_name is not null or business_name is not null)
);
-- One live lead per email (merged leads keep their email for history).
create unique index leads_email_live_uniq on public.leads (email) where email is not null and merged_into_id is null;
create index leads_phone_idx on public.leads (phone_normalized) where phone_normalized is not null;
create index leads_created_idx on public.leads (created_at desc);
create index leads_status_idx on public.leads (status) where deleted_at is null;
create index leads_owner_idx on public.leads (owner_id);
create index leads_follow_up_idx on public.leads (follow_up_at) where deleted_at is null;
create index leads_tags_idx on public.leads using gin (tags);
create index leads_search_trgm on public.leads using gin (
  (coalesce(first_name,'') || ' ' || coalesce(last_name,'') || ' ' || coalesce(email::text,'') || ' ' || coalesce(business_name,''))
  extensions.gin_trgm_ops);

-- Every raw submission (accepted or rejected), for auditing and idempotency.
create table public.lead_submissions (
  id               uuid primary key default gen_random_uuid(),
  lead_id          uuid references public.leads (id) on delete set null,
  idempotency_key  text unique check (idempotency_key is null or length(idempotency_key) between 8 and 128),
  status           text not null check (status in ('created','updated','rejected')),
  reject_reason    text,
  form_name        text,
  form_type        text,
  source           text,
  landing_page     text,
  referrer         text,
  payload          jsonb not null default '{}'::jsonb,
  ip_hash          text,
  user_agent       text,
  created_at       timestamptz not null default now()
);
create index lead_submissions_lead_idx on public.lead_submissions (lead_id, created_at desc);
create index lead_submissions_created_idx on public.lead_submissions (created_at desc);

-- Marketing touches (first touch / last touch / per-submission).
create table public.attribution_events (
  id             uuid primary key default gen_random_uuid(),
  lead_id        uuid not null references public.leads (id) on delete cascade,
  submission_id  uuid references public.lead_submissions (id) on delete set null,
  touch          text not null check (touch in ('first','last')),
  source         text,
  medium         text,
  campaign       text,
  content        text,
  term           text,
  gclid          text,
  gbraid         text,
  wbraid         text,
  fbclid         text,
  landing_page   text,
  referrer       text,
  meta           jsonb not null default '{}'::jsonb, -- campaign/ad/form ids for Meta, etc.
  occurred_at    timestamptz not null default now(),
  created_at     timestamptz not null default now()
);
create index attribution_lead_idx on public.attribution_events (lead_id, occurred_at);
create index attribution_campaign_idx on public.attribution_events (source, campaign);
create index attribution_gclid_idx on public.attribution_events (gclid) where gclid is not null;

alter table public.leads
  add constraint leads_first_touch_fk foreign key (first_touch_id) references public.attribution_events (id) on delete set null,
  add constraint leads_last_touch_fk  foreign key (last_touch_id)  references public.attribution_events (id) on delete set null;

create table public.consent_records (
  id            uuid primary key default gen_random_uuid(),
  lead_id       uuid references public.leads (id) on delete cascade,
  contact_id    uuid references public.contacts (id) on delete cascade,
  consent_type  text not null check (consent_type in ('marketing_email','sms','phone','ad_user_data','ad_personalization','analytics','terms')),
  granted       boolean not null,
  source        text not null default 'website',
  text_shown    text,
  ip_hash       text,
  recorded_at   timestamptz not null default now(),
  created_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  check (lead_id is not null or contact_id is not null)
);
create index consent_lead_idx on public.consent_records (lead_id, consent_type, recorded_at desc);

-- ---------------------------------------------------------------------------
-- Products & services (prices are data, never hard-coded)
-- ---------------------------------------------------------------------------
create table public.products (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null,
  description        text not null default '',
  kind               text not null check (kind in ('one_time','subscription','setup_fee')),
  unit_amount_cents  bigint not null check (unit_amount_cents >= 0),
  currency           char(3) not null default 'USD',
  billing_interval   text check (billing_interval in ('month','year')),
  is_active          boolean not null default true,
  stripe_product_id  text unique,
  stripe_price_id    text unique,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check ((kind = 'subscription') = (billing_interval is not null))
);

-- ---------------------------------------------------------------------------
-- Customers
-- ---------------------------------------------------------------------------
create table public.customers (
  id                    uuid primary key default gen_random_uuid(),
  name                  text not null check (length(trim(name)) > 0),
  email                 extensions.citext,
  phone                 text,
  website_url           text,
  company_id            uuid references public.companies (id) on delete set null,
  primary_contact_id    uuid references public.contacts (id) on delete set null,
  lead_id               uuid unique references public.leads (id) on delete set null,
  owner_id              uuid references public.profiles (id) on delete set null,
  status                text not null default 'pending_payment'
                        check (status in ('pending_payment','active','paused','churned')),
  project_status        text not null default 'awaiting_onboarding'
                        check (project_status in ('awaiting_onboarding','gathering_requirements','design_in_progress',
                                                  'development','awaiting_approval','published','maintenance')),
  subscription_plan     text,
  monthly_price_cents   bigint not null default 0 check (monthly_price_cents >= 0),  -- contracted, not collected
  setup_fee_cents       bigint not null default 0 check (setup_fee_cents >= 0),
  next_billing_date     date,
  onboarding_checklist  jsonb not null default '[]'::jsonb,  -- [{label, done, done_at}]
  tags                  text[] not null default '{}',
  custom_fields         jsonb not null default '{}'::jsonb,
  customer_since        date,
  churned_at            timestamptz,
  created_by            uuid references public.profiles (id) on delete set null default auth.uid(),
  deleted_at            timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create unique index customers_email_live_uniq on public.customers (email) where email is not null and deleted_at is null;
create index customers_status_idx on public.customers (status) where deleted_at is null;
create index customers_name_trgm on public.customers using gin (name extensions.gin_trgm_ops);

alter table public.leads
  add constraint leads_converted_customer_fk foreign key (converted_customer_id) references public.customers (id) on delete set null;

create table public.customer_services (
  id                 uuid primary key default gen_random_uuid(),
  customer_id        uuid not null references public.customers (id) on delete cascade,
  product_id         uuid references public.products (id) on delete set null,
  name               text not null,
  unit_amount_cents  bigint not null check (unit_amount_cents >= 0),
  quantity           int not null default 1 check (quantity > 0),
  billing            text not null check (billing in ('one_time','month','year')),
  status             text not null default 'active' check (status in ('active','canceled')),
  started_on         date not null default current_date,
  ended_on           date,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index customer_services_customer_idx on public.customer_services (customer_id);

-- ---------------------------------------------------------------------------
-- Pipeline & deals
-- ---------------------------------------------------------------------------
create table public.pipeline_stages (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  position     int  not null,
  probability  int  not null check (probability between 0 and 100),
  kind         text not null default 'open' check (kind in ('open','won','lost')),
  color        text not null default 'slate',
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index pipeline_one_won  on public.pipeline_stages (kind) where kind = 'won'  and is_active;
create unique index pipeline_one_lost on public.pipeline_stages (kind) where kind = 'lost' and is_active;

insert into public.pipeline_stages (name, position, probability, kind, color) values
  ('New Lead',           1,   5, 'open', 'slate'),
  ('Attempted Contact',  2,  10, 'open', 'slate'),
  ('Contacted',          3,  15, 'open', 'blue'),
  ('Qualified',          4,  25, 'open', 'blue'),
  ('Demo Scheduled',     5,  40, 'open', 'violet'),
  ('Demo Completed',     6,  55, 'open', 'violet'),
  ('Proposal Sent',      7,  65, 'open', 'amber'),
  ('Negotiation',        8,  75, 'open', 'amber'),
  ('Payment Pending',    9,  90, 'open', 'orange'),
  ('Closed Won',        10, 100, 'won',  'green'),
  ('Closed Lost',       11,   0, 'lost', 'red');

create table public.deals (
  id                    uuid primary key default gen_random_uuid(),
  title                 text not null check (length(trim(title)) > 0),
  lead_id               uuid references public.leads (id) on delete set null,
  customer_id           uuid references public.customers (id) on delete set null,
  company_id            uuid references public.companies (id) on delete set null,
  stage_id              uuid not null references public.pipeline_stages (id),
  value_cents           bigint not null default 0 check (value_cents >= 0),  -- one-time value
  mrr_cents             bigint not null default 0 check (mrr_cents >= 0),    -- recurring monthly value
  currency              char(3) not null default 'USD',
  probability           int check (probability between 0 and 100),           -- null = stage default
  expected_close_date   date,
  owner_id              uuid references public.profiles (id) on delete set null,
  next_action           text,
  follow_up_at          timestamptz,
  lost_reason           text,
  position              double precision not null default 0,  -- ordering inside a Kanban column
  stage_changed_at      timestamptz not null default now(),
  won_at                timestamptz,
  lost_at               timestamptz,
  created_by            uuid references public.profiles (id) on delete set null default auth.uid(),
  deleted_at            timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index deals_stage_idx on public.deals (stage_id, position) where deleted_at is null;
create index deals_lead_idx on public.deals (lead_id);
create index deals_customer_idx on public.deals (customer_id);
create index deals_owner_idx on public.deals (owner_id);

create table public.deal_stage_history (
  id             uuid primary key default gen_random_uuid(),
  deal_id        uuid not null references public.deals (id) on delete cascade,
  from_stage_id  uuid references public.pipeline_stages (id) on delete set null,
  to_stage_id    uuid not null references public.pipeline_stages (id),
  changed_by     uuid references public.profiles (id) on delete set null,
  changed_at     timestamptz not null default now()
);
create index deal_stage_history_deal_idx on public.deal_stage_history (deal_id, changed_at);

-- ---------------------------------------------------------------------------
-- Activities (timeline), notes, tasks, notifications
-- ---------------------------------------------------------------------------
create table public.activities (
  id           uuid primary key default gen_random_uuid(),
  type         text not null check (type in ('note','call','email','meeting','sms','submission','status_change',
                                             'stage_change','task','merge','conversion','system')),
  direction    text check (direction in ('inbound','outbound')),
  subject      text not null,
  body         text,
  metadata     jsonb not null default '{}'::jsonb,
  lead_id      uuid references public.leads (id) on delete cascade,
  deal_id      uuid references public.deals (id) on delete cascade,
  customer_id  uuid references public.customers (id) on delete cascade,
  actor_id     uuid references public.profiles (id) on delete set null default auth.uid(),
  occurred_at  timestamptz not null default now(),
  created_at   timestamptz not null default now(),
  check (lead_id is not null or deal_id is not null or customer_id is not null)
);
create index activities_lead_idx on public.activities (lead_id, occurred_at desc);
create index activities_deal_idx on public.activities (deal_id, occurred_at desc);
create index activities_customer_idx on public.activities (customer_id, occurred_at desc);

create table public.notes (
  id           uuid primary key default gen_random_uuid(),
  body         text not null check (length(trim(body)) > 0),
  pinned       boolean not null default false,
  lead_id      uuid references public.leads (id) on delete cascade,
  deal_id      uuid references public.deals (id) on delete cascade,
  customer_id  uuid references public.customers (id) on delete cascade,
  author_id    uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (lead_id is not null or deal_id is not null or customer_id is not null)
);
create index notes_lead_idx on public.notes (lead_id);
create index notes_deal_idx on public.notes (deal_id);
create index notes_customer_idx on public.notes (customer_id);

create table public.tasks (
  id               uuid primary key default gen_random_uuid(),
  title            text not null check (length(trim(title)) > 0),
  description      text,
  type             text not null default 'follow_up'
                   check (type in ('follow_up','call','meeting','onboarding','deadline','other')),
  priority         text not null default 'medium' check (priority in ('low','medium','high','urgent')),
  status           text not null default 'open' check (status in ('open','in_progress','done','canceled')),
  due_at           timestamptz,
  completed_at     timestamptz,
  recurrence       text check (recurrence in ('daily','weekly','monthly')),
  parent_task_id   uuid references public.tasks (id) on delete set null,
  assignee_id      uuid references public.profiles (id) on delete set null,
  lead_id          uuid references public.leads (id) on delete cascade,
  deal_id          uuid references public.deals (id) on delete cascade,
  customer_id      uuid references public.customers (id) on delete cascade,
  source           text not null default 'manual' check (source in ('manual','automation','system')),
  created_by       uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index tasks_open_due_idx on public.tasks (due_at) where status in ('open','in_progress');
create index tasks_assignee_idx on public.tasks (assignee_id, status);
create index tasks_lead_idx on public.tasks (lead_id);
create index tasks_deal_idx on public.tasks (deal_id);
create index tasks_customer_idx on public.tasks (customer_id);

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  type        text not null,
  title       text not null,
  body        text,
  link        text,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

-- Fixed-window rate limiting for public endpoints (service role only).
create table public.rate_limits (
  bucket        text not null,
  window_start  timestamptz not null,
  hits          int not null default 0,
  primary key (bucket, window_start)
);

-- ---------------------------------------------------------------------------
-- updated_at + audit triggers
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['companies','contacts','leads','products','customers','customer_services',
                           'pipeline_stages','deals','notes','tasks'] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
                   t || '_updated_at', t);
  end loop;
  foreach t in array array['companies','contacts','leads','products','customers','customer_services',
                           'pipeline_stages','deals','tasks','consent_records'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_trigger()',
                   'audit_' || t, t);
  end loop;
end $$;
