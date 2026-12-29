-- Runs the sheet-sync Edge Function every 5 minutes. It needs two Vault secrets, sheet_sync_url and
-- sheet_sync_secret, and does nothing without them, so development databases never sync real leads.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.run_sheet_sync()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_url    text := (select decrypted_secret from vault.decrypted_secrets where name = 'sheet_sync_url');
  v_secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'sheet_sync_secret');
begin
  if v_url is null or v_secret is null then return; end if;
  perform net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-secret', v_secret),
    timeout_milliseconds := 60000);
end $$;
revoke all on function public.run_sheet_sync() from public, anon, authenticated, service_role;

select cron.schedule('sheet-sync', '*/5 * * * *', 'select public.run_sheet_sync()');
-- The scheduler records every run and never clears them itself.
select cron.schedule('clear-cron-history', '17 4 * * *', $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);
