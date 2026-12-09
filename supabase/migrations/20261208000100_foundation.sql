-- GeckoAI CRM — Foundation: extensions, roles, profiles, invitations, settings, audit log.
-- All timestamps are timestamptz (stored UTC). All money is bigint minor units (cents).

create extension if not exists citext with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Roles (rank based: a higher rank includes every lower permission)
-- ---------------------------------------------------------------------------
create table public.roles (
  key         text primary key,
  name        text not null,
  description text not null default '',
  rank        int  not null unique,
  created_at  timestamptz not null default now()
);

insert into public.roles (key, name, description, rank) values
  ('owner',  'Owner',         'Full access, including team ownership and permanent deletion', 40),
  ('admin',  'Administrator', 'Full CRM access, settings and team management',                  30),
  ('sales',  'Sales',         'Create and edit leads, deals, customers and tasks',              20),
  ('viewer', 'Viewer',        'Read-only access to CRM data',                                   10);

-- ---------------------------------------------------------------------------
-- Profiles: one per auth user. Created only through invitation (see trigger).
-- ---------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       extensions.citext not null unique,
  full_name   text not null default '',
  role        text not null default 'viewer' references public.roles (key),
  timezone    text not null default 'UTC',
  avatar_url  text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

create table public.invitations (
  id          uuid primary key default gen_random_uuid(),
  email       extensions.citext not null,
  role        text not null references public.roles (key) check (role <> 'owner'),
  invited_by  uuid references public.profiles (id) on delete set null,
  expires_at  timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  revoked_at  timestamptz,
  created_at  timestamptz not null default now()
);
create unique index invitations_open_email_uniq on public.invitations (email)
  where accepted_at is null and revoked_at is null;

-- ---------------------------------------------------------------------------
-- Role helpers (security definer so RLS policies can call them cheaply)
-- ---------------------------------------------------------------------------
create or replace function public.current_user_role()
returns text language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.is_active
$$;

create or replace function public.has_role(min_role text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select r.rank from public.profiles p join public.roles r on r.key = p.role
      where p.id = auth.uid() and p.is_active)
    >= (select r2.rank from public.roles r2 where r2.key = min_role),
    false)
$$;

create or replace function public.is_staff()   returns boolean language sql stable set search_path = '' as $$ select public.has_role('viewer') $$;
create or replace function public.can_write()  returns boolean language sql stable set search_path = '' as $$ select public.has_role('sales')  $$;
create or replace function public.is_admin()   returns boolean language sql stable set search_path = '' as $$ select public.has_role('admin')  $$;
create or replace function public.is_owner()   returns boolean language sql stable set search_path = '' as $$ select public.has_role('owner')  $$;

-- True when the *request* comes from a trusted backend (service role, migrations, seeds).
-- Uses the JWT role, not current_user, because current_user is the owner inside
-- security definer functions.
create or replace function public.is_backend()
returns boolean language sql stable set search_path = '' as $$
  select coalesce(nullif(auth.role(), ''), 'service_role') not in ('authenticated', 'anon')
$$;

-- Invite-only registration. Signups are also disabled in Auth config; this is defence in depth.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_inv  public.invitations;
  v_role text;
begin
  select * into v_inv from public.invitations
   where email = new.email::extensions.citext
     and accepted_at is null and revoked_at is null and expires_at > now()
   order by created_at desc limit 1;

  if found then
    v_role := v_inv.role;
    update public.invitations set accepted_at = now() where id = v_inv.id;
  elsif not exists (select 1 from public.profiles) then
    v_role := 'owner'; -- bootstrap: the very first account (created with the service role) owns the CRM
  else
    raise exception 'Registration is invite-only' using errcode = '42501';
  end if;

  -- New users start in the business time zone (falls back to UTC); app_settings is created later in this file.
  insert into public.profiles (id, email, full_name, role, timezone)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''), v_role,
          coalesce((select value ->> 'timezone' from public.app_settings where key = 'business'), 'UTC'));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Prevent privilege escalation through profile updates.
create or replace function public.guard_profile_changes()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- validate time zone (raises on unknown zone)
  perform now() at time zone new.timezone;

  if public.is_backend() then
    return new;
  end if;

  if new.email is distinct from old.email then
    raise exception 'Email is managed by authentication' using errcode = '42501';
  end if;

  if new.role is distinct from old.role or new.is_active is distinct from old.is_active then
    if not public.is_admin() then
      raise exception 'Only administrators can change roles or access' using errcode = '42501';
    end if;
    if (new.role = 'owner' or old.role = 'owner') and not public.is_owner() then
      raise exception 'Only an owner can grant or change owner access' using errcode = '42501';
    end if;
    if old.id = auth.uid() and old.role = 'owner'
       and not exists (select 1 from public.profiles where role = 'owner' and is_active and id <> old.id) then
      raise exception 'The last active owner cannot be demoted or deactivated' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_changes();

-- ---------------------------------------------------------------------------
-- Application settings (key/value, admin editable)
-- ---------------------------------------------------------------------------
create table public.app_settings (
  key         text primary key,
  value       jsonb not null,
  description text not null default '',
  updated_by  uuid references public.profiles (id) on delete set null,
  updated_at  timestamptz not null default now()
);
create trigger app_settings_updated_at before update on public.app_settings
  for each row execute function public.set_updated_at();

insert into public.app_settings (key, value, description) values
  ('business', jsonb_build_object(
      'name', 'GeckoAI',
      'timezone', 'America/New_York',
      'currency', 'USD',
      'notification_email', null),
   'Business profile and defaults'),
  ('lead_scoring', jsonb_build_object(
      'service_keywords', jsonb_build_object(
          'automation', 25, 'ai', 25, 'management', 25, 'maintenance', 20,
          'subscription', 20, 'website', 20, 'redesign', 20, 'seo', 10),
      'intent', jsonb_build_object(
          'has_phone', 5, 'has_business_name', 5, 'has_website', 5,
          'message_min_length', 40, 'detailed_message', 10,
          'high_intent_forms', jsonb_build_array('demo', 'consultation', 'quote', 'booking'),
          'high_intent_form', 15),
      'budget', jsonb_build_object('has_budget', 5, 'high_value_cents', 300000, 'high_value', 15),
      'engagement', jsonb_build_object('per_activity', 2, 'max', 10, 'inbound_reply', 10),
      'recency', jsonb_build_object('within_1_day', 15, 'within_7_days', 10, 'within_30_days', 5),
      'thresholds', jsonb_build_object('hot', 60, 'warm', 30)),
   'Configurable lead scoring weights (score is capped at 100)'),
  ('lost_reasons', '["Price too high","Chose a competitor","No budget","No response","Not a fit","Timing / postponed","Other"]'::jsonb,
   'Options offered when a deal is marked Closed Lost'),
  ('onboarding_checklist', '["Kickoff call scheduled","Brand assets received","Domain & hosting access","Content collected","Sitemap approved","Analytics & tracking installed"]'::jsonb,
   'Default onboarding checklist for new customers'),
  ('lead_capture', jsonb_build_object(
      'follow_up_due_minutes', 15,
      'default_assignee_id', null,
      'rate_limit_per_ip_per_hour', 10,
      'min_fill_seconds', 3),
   'Website lead capture behaviour');

-- ---------------------------------------------------------------------------
-- Audit log
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id          uuid primary key default gen_random_uuid(),
  actor_id    uuid,
  action      text not null,
  table_name  text not null,
  record_id   uuid,
  old_data    jsonb,
  new_data    jsonb,
  created_at  timestamptz not null default now()
);
create index audit_logs_record_idx on public.audit_logs (table_name, record_id, created_at desc);
create index audit_logs_created_idx on public.audit_logs (created_at desc);

create or replace function public.audit_trigger()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and to_jsonb(new) - 'updated_at' = to_jsonb(old) - 'updated_at' then
    return new; -- no-op update
  end if;
  insert into public.audit_logs (actor_id, action, table_name, record_id, old_data, new_data)
  values (
    auth.uid(),
    lower(tg_op),
    tg_table_name,
    case when tg_op = 'DELETE' then old.id else new.id end,
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

create trigger audit_profiles after insert or update or delete on public.profiles
  for each row execute function public.audit_trigger();
create trigger audit_invitations after insert or update or delete on public.invitations
  for each row execute function public.audit_trigger();
