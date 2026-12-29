-- The team works in Central Time. New team members start in the business time zone (see handle_new_user);
-- anyone can still choose their own from the top bar or Settings.
update public.app_settings
   set value = jsonb_set(value, '{timezone}', '"America/Chicago"')
 where key = 'business' and value ->> 'timezone' = 'America/New_York';

-- Move people who are still on the old default.
update public.profiles set timezone = 'America/Chicago' where timezone = 'America/New_York';
