begin;
create extension if not exists pgtap with schema extensions;
select plan(4);
select is((select schedule from cron.job where jobname = 'sheet-sync'), '*/5 * * * *', 'the sync runs every 5 minutes');
select ok(not has_function_privilege('authenticated', 'public.run_sheet_sync()', 'execute'), 'signed-in users cannot start it');
select ok(not has_function_privilege('anon', 'public.run_sheet_sync()', 'execute'), 'visitors cannot start it');
select lives_ok('select public.run_sheet_sync()', 'it does nothing when it is not set up');
select * from finish();
rollback;
