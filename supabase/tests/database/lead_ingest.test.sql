-- Website lead ingestion: creation, idempotency, de-duplication, attribution, tasks
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

select is(public.ingest_lead_submission('{
  "idempotency_key":"key-0000000001","first_name":"Test","last_name":"Lead","email":"Test.Lead@Example.org",
  "phone":"+1 (832) 757-2651","phone_e164":"+18327572651","phone_country":"US","requested_service":"AI automation","form_type":"demo","form_name":"Demo form",
  "message":"We want to automate our booking and follow-ups for the clinic.",
  "attribution":{"first_touch":{"utm_source":"google","utm_medium":"cpc","utm_campaign":"brand","gclid":"G-FIRST"},
                 "last_touch":{"utm_source":"newsletter","utm_medium":"email"}},
  "consent":{"marketing_email":true,"sms":false}}'::jsonb) ->> 'status', 'created', 'new submission creates a lead');

select is((select count(*) from public.leads where email = 'test.lead@example.org'), 1::bigint, 'email stored normalised');
select is((select a.gclid from public.leads l join public.attribution_events a on a.id = l.first_touch_id where l.email = 'test.lead@example.org'),
          'G-FIRST', 'first touch keeps gclid');
select is((select a.source from public.leads l join public.attribution_events a on a.id = l.last_touch_id where l.email = 'test.lead@example.org'),
          'newsletter', 'last touch recorded');
select is((select count(*) from public.consent_records c join public.leads l on l.id = c.lead_id where l.email = 'test.lead@example.org'),
          2::bigint, 'explicit consent choices recorded');
select is((select count(*) from public.tasks t join public.leads l on l.id = t.lead_id where l.email = 'test.lead@example.org' and t.type = 'follow_up'),
          1::bigint, 'follow-up task created');
select ok((select count(*) from public.notifications where title like 'New lead: Test Lead') >= 2, 'team notified');

-- Retry with the same idempotency key: no new records
select is(public.ingest_lead_submission('{"idempotency_key":"key-0000000001","email":"test.lead@example.org"}'::jsonb) ->> 'status',
          'replayed', 'same idempotency key is replayed');
select is((select count(*) from public.lead_submissions where idempotency_key = 'key-0000000001'), 1::bigint, 'only one submission row for the key');

-- Same email, new submission: updates the existing lead, keeps first touch, no extra task
select is(public.ingest_lead_submission('{"idempotency_key":"key-0000000002","email":"TEST.LEAD@example.org","business_name":"Clinic Co",
  "attribution":{"first_touch":{"utm_source":"bing"},"last_touch":{"utm_source":"facebook","fbclid":"FB1"}}}'::jsonb) ->> 'status',
  'updated', 'duplicate email updates existing lead');
select is((select count(*) from public.leads where email = 'test.lead@example.org'), 1::bigint, 'no duplicate lead created');
select is((select a.gclid from public.leads l join public.attribution_events a on a.id = l.first_touch_id where l.email = 'test.lead@example.org'),
          'G-FIRST', 'first touch is preserved on resubmission');
select is((select business_name from public.leads where email = 'test.lead@example.org'), 'Clinic Co', 'blank fields are filled');
select is((select count(*) from public.tasks t join public.leads l on l.id = t.lead_id where l.email = 'test.lead@example.org' and t.type = 'follow_up' and t.status = 'open'),
          1::bigint, 'no duplicate open follow-up task');

-- Same phone, different email: new lead flagged as possible duplicate (never auto-merged)
select isnt(public.ingest_lead_submission('{"email":"other.person@example.org","phone":"832-757-2651 ext. 204","phone_e164":"+18327572651","phone_country":"US","phone_ext":"204"}'::jsonb) ->> 'possible_duplicate_of',
            null, 'phone match is flagged as a possible duplicate');


-- A bad phone number is saved and flagged, never rejected
select is(public.ingest_lead_submission('{"phone":"12","phone_e164":"junk","phone_country":"xx","phone_ext":"abc"}'::jsonb) ->> 'status',
          'created', 'unusable phone still creates a lead');
select is((select phone_e164 from public.leads where phone = '12'), null, 'unusable phone is left unconfirmed');
select is((select phone from public.leads where email = 'other.person@example.org'), '832-757-2651 ext. 204', 'number kept as entered');
select is((select phone_ext from public.leads where email = 'other.person@example.org'), '204', 'extension stored separately');

-- However it is typed, a number finds the same leads
select is((select count(*) from public.global_search(q) where phone_e164 = '+18327572651'), 2::bigint, 'search finds ' || q)
  from unnest(array['8327572651', '832-757-2651', '(832) 757-2651']) q;

-- Changing only the original number drops the stale parsed value; punctuation alone does not
update public.leads set phone = '(832) 757-2651' where email = 'other.person@example.org';
select is((select phone_e164 from public.leads where email = 'other.person@example.org'), '+18327572651', 'same digits keep E.164');
update public.leads set phone = '09303421128' where email = 'other.person@example.org';
select is((select phone_e164 from public.leads where email = 'other.person@example.org'), null, 'stale E.164 is dropped');

select * from finish();
rollback;
