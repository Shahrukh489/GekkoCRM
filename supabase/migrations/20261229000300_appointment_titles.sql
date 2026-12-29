-- Optional appointment titles. Blank (null) means "use the default": "Website Demo - Jane Smith".
alter table public.appointments alter column title drop not null;
alter table public.appointments drop constraint appointments_title_check;
alter table public.appointments add constraint appointments_title_check check (length(trim(title)) > 0 and length(title) <= 100);

-- The form used to fill the title in from the type. Clear those so they show the default; typed titles stay.
-- This runs before title changes are logged, and keeps updated_at, because nobody edited these appointments.
alter table public.appointments disable trigger appointments_updated_at;
update public.appointments set title = null where title = case type
  when 'website_demo' then 'Website Demo' when 'ai_voice_demo' then 'AI Voice Demo' when 'gekkosuite_demo' then 'GekkoSuite Demo'
  when 'follow_up_call' then 'Follow-up Call' when 'onboarding' then 'Onboarding' else 'Other' end;
alter table public.appointments enable trigger appointments_updated_at;

-- The title people see. Keep in step with titleOrDefault in apps/crm/src/lib/calendar.ts.
create or replace function public.appointment_title(a public.appointments)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(a.title, case a.type
    when 'website_demo' then 'Website Demo' when 'ai_voice_demo' then 'AI Voice Demo' when 'gekkosuite_demo' then 'GekkoSuite Demo'
    when 'follow_up_call' then 'Follow-up Call' when 'onboarding' then 'Onboarding' else 'Other' end
    || ' - ' || coalesce((select c.name from public.customers c where c.id = a.customer_id),
      (select coalesce(nullif(concat_ws(' ', nullif(l.first_name, ''), nullif(l.last_name, '')), ''), nullif(l.business_name, ''), nullif(l.email, ''))
         from public.leads l where l.id = a.lead_id), 'Unnamed'))
$$;
revoke all on function public.appointment_title(public.appointments) from public, anon, authenticated;

create or replace function public.appointments_log_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  fmt     constant text := 'YYYY-MM-DD"T"HH24:MI:SS"Z"';
  v_start text := to_char(new.starts_at at time zone 'UTC', fmt);
  v_title text := public.appointment_title(new);
begin
  if tg_op = 'INSERT' then
    insert into public.activities (type, subject, body, metadata, lead_id, customer_id, deal_id)
    values ('appointment', 'Appointment created: ' || v_title, v_start, jsonb_build_object('appointment_id', new.id),
            new.lead_id, new.customer_id, new.deal_id);
    return new;
  end if;
  if new.title is distinct from old.title then
    insert into public.activities (type, subject, body, metadata, lead_id, customer_id, deal_id)
    values ('appointment', 'Appointment title changed', 'From "' || public.appointment_title(old) || '" to "' || v_title || '"',
            jsonb_build_object('appointment_id', new.id), new.lead_id, new.customer_id, new.deal_id);
  end if;
  if new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at then
    insert into public.activities (type, subject, body, metadata, lead_id, customer_id, deal_id)
    values ('appointment', 'Appointment rescheduled: ' || v_title,
            'From ' || to_char(old.starts_at at time zone 'UTC', fmt) || ' to ' || v_start,
            jsonb_build_object('appointment_id', new.id), new.lead_id, new.customer_id, new.deal_id);
  end if;
  if new.status is distinct from old.status and new.status in ('completed', 'canceled') then
    insert into public.activities (type, subject, body, metadata, lead_id, customer_id, deal_id)
    values ('appointment', 'Appointment ' || new.status || ': ' || v_title, v_start,
            jsonb_build_object('appointment_id', new.id), new.lead_id, new.customer_id, new.deal_id);
  end if;
  return new;
end $$;
