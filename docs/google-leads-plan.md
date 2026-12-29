# Leads from Google Sheets → CRM

```
Facebook lead form  →  "Facebook Leads" sheet                 ┐
                                                              ├→  sync (every 5 min)  →  CRM  →  email
Google Ads  →  Lovable website form  →  "Demo Requests" sheet ┘
```

The website also keeps sending its own Resend email.

## How it works

- The `sheet-sync` Edge Function on Supabase reads both sheets through a read-only Google service account,
  `crm-sheets-reader`. The database scheduler (the `sheet-sync` job in `cron.job`) calls it every 5 minutes, day and night.
- If a sync fails, sales@gekko-ai.com gets an email, at most once every 6 hours. Leads stay in the sheets and are retried.
- The old Windows scheduled task **GekkoCRM Sheet Sync** is turned off. It is only a fallback.
- Each row is saved once, using the sheet's own ID. A repeat email updates the existing lead.
- Rows submitted before `SYNC_SINCE` are ignored.
- New leads can get an automatic reply asking them to schedule a call. It is on for
  the sheets named in the `AUTO_REPLY` secret: `facebook`, `website` or `facebook,website`. Empty means off. It goes out once per new lead, never to repeat leads. Send yourself a
  sample with `npm run test:email -- --reply=you@example.com`. The wording is in
  `supabase/functions/_shared/lead-welcome-email.ts`.
- Sources: Facebook rows are **Facebook / Instagram**. Website rows are **Website**, or **Google Ads** if the row has a
  Google click ID.
- Don't rename the sheet tabs or the ID, date, name, email or phone columns. The sync stops with an error if it can't
  find them.

| What | Where |
|---|---|
| Settings | Supabase → Edge Functions → Secrets: `FACEBOOK_SHEET_ID`, `WEBSITE_SHEET_ID`, `SYNC_SINCE`, `AUTO_REPLY` |
| Google key | The `GOOGLE_SERVICE_ACCOUNT_JSON` secret, and `.secrets\crm-sheets-reader.json` in your user folder |
| Log | Supabase → Edge Functions → `sheet-sync` → Logs (row numbers and counts, no contact details) |
| Trial run from this computer | `npm run sync:sheets -- --dry-run` (settings in `.env.sheets.local`) |
| Pause | `select cron.unschedule('sheet-sync');` in the Supabase SQL editor |
| Resume | `select cron.schedule('sheet-sync', '*/5 * * * *', 'select public.run_sheet_sync()');` |

## Still to do

- [ ] Turn on the automatic reply for website leads, if the website doesn't already email them.
- [ ] Submit a test on the website with `?gclid=test123` in the address, and check it arrives as **Google Ads**.
- [x] Older Facebook leads imported (108 people from 109 rows; the row marked "DELETE" was left out).
- [ ] Check that auto-tagging is on in Google Ads.
- [x] The sync runs online, so it doesn't depend on this computer.
