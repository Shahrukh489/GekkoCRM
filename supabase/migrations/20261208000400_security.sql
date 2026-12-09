-- GeckoAI CRM — Row level security, grants and realtime.
-- Model: anonymous visitors get nothing. Every CRM user (viewer+) can read business data;
-- sales+ can create/edit; admin+ can hard-delete and manage settings; owner manages owners.

-- ---------------------------------------------------------------------------
-- Lock down anonymous access entirely
-- ---------------------------------------------------------------------------
revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from public, anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from public, anon;

-- Backend-only functions: never callable from the browser.
revoke execute on function public.ingest_lead_submission(jsonb, text, text) from authenticated;
revoke execute on function public.log_rejected_submission(jsonb, text, text, text) from authenticated;
revoke execute on function public.hit_rate_limit(text, int, int) from authenticated;
revoke execute on function public.notify_team(text, text, text, text, text) from authenticated;
revoke execute on function public.handle_new_user() from authenticated;
grant  execute on function public.ingest_lead_submission(jsonb, text, text) to service_role;
grant  execute on function public.log_rejected_submission(jsonb, text, text, text) to service_role;
grant  execute on function public.hit_rate_limit(text, int, int) to service_role;

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['roles','profiles','invitations','app_settings','audit_logs','companies','contacts',
                           'leads','lead_submissions','attribution_events','consent_records','products','customers',
                           'customer_services','pipeline_stages','deals','deal_stage_history','activities','notes',
                           'tasks','notifications','rate_limits'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Standard business tables: staff read, sales write, admin hard delete.
do $$
declare t text;
begin
  foreach t in array array['companies','contacts','leads','customers','customer_services','deals','tasks'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.is_staff())', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.can_write())', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.can_write()) with check (public.can_write())', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.is_admin())', t || '_delete', t);
  end loop;
end $$;

-- Configuration tables: staff read, admin write.
do $$
declare t text;
begin
  foreach t in array array['products','pipeline_stages','app_settings'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.is_staff())', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_admin())', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.is_admin()) with check (public.is_admin())', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.is_admin())', t || '_delete', t);
  end loop;
end $$;

-- Append-only history: staff read; writes happen through triggers / functions.
create policy lead_submissions_select   on public.lead_submissions   for select to authenticated using (public.is_staff());
create policy attribution_select        on public.attribution_events for select to authenticated using (public.is_staff());
create policy deal_stage_history_select on public.deal_stage_history for select to authenticated using (public.is_staff());
create policy consent_select            on public.consent_records    for select to authenticated using (public.is_staff());
create policy consent_insert            on public.consent_records    for insert to authenticated with check (public.can_write());

create policy activities_select on public.activities for select to authenticated using (public.is_staff());
create policy activities_insert on public.activities for insert to authenticated
  with check (public.can_write() and actor_id = auth.uid());
create policy activities_delete on public.activities for delete to authenticated using (public.is_admin());

-- Notes: anyone sales+ can add; authors (or admins) edit/delete their own.
create policy notes_select on public.notes for select to authenticated using (public.is_staff());
create policy notes_insert on public.notes for insert to authenticated with check (public.can_write() and author_id = auth.uid());
create policy notes_update on public.notes for update to authenticated
  using (public.can_write() and (author_id = auth.uid() or public.is_admin()))
  with check (public.can_write() and (author_id = auth.uid() or public.is_admin()));
create policy notes_delete on public.notes for delete to authenticated
  using (public.can_write() and (author_id = auth.uid() or public.is_admin()));

-- Notifications: private to each user.
create policy notifications_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

-- Team & access
create policy roles_select on public.roles for select to authenticated using (public.is_staff());
create policy profiles_select on public.profiles for select to authenticated using (public.is_staff() or id = auth.uid());
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());
create policy invitations_admin on public.invitations for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy audit_logs_select on public.audit_logs for select to authenticated using (public.is_admin());

-- rate_limits: no policies => no access except service role (which bypasses RLS).


-- ---------------------------------------------------------------------------
-- Realtime for in-app notifications and live boards
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications, public.leads, public.deals, public.tasks;
  end if;
end $$;
