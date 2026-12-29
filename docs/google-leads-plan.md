# Leads from Google Sheets → CRM

```
Facebook lead form  →  "Facebook Leads" sheet                 ┐
                                                              ├→  sync (every 5 min)  →  CRM  →  email
Google Ads  →  Lovable website form  →  "Demo Requests" sheet ┘
```

The website also keeps sending its own Resend email.

## How it works

- `scripts/sync-google-sheets.mjs` reads both sheets through a read-only Google service account, `crm-sheets-reader`.
- The Windows scheduled task **GekkoCRM Sheet Sync** runs it every 5 minutes while you're signed in to this computer.
  It saves to the hosted CRM, so Docker isn't needed. While the computer is off, leads wait in the sheets and sync later.
- Each row is saved once, using the sheet's own ID. A repeat email updates the existing lead.
- Rows submitted before `SYNC_SINCE` are ignored.
- New leads can get an automatic reply asking them to schedule a call. It is off until `AUTO_REPLY` in `.env.sheets.local`
  names the sheets, such as `AUTO_REPLY=facebook`. It goes out once per new lead, never to repeat leads. Send yourself a
  sample with `npm run test:email -- --reply=you@example.com`. The wording is in
  `supabase/functions/_shared/lead-welcome-email.ts`.
- Sources: Facebook rows are **Facebook / Instagram**. Website rows are **Website**, or **Google Ads** if the row has a
  Google click ID.
- Don't rename the sheet tabs or the ID, date, name, email or phone columns. The sync stops with an error if it can't
  find them.

| What | Where |
|---|---|
| Settings | `.env.sheets.local` (git-ignored; template in `scripts/sheets.env.example`) |
| Google key | `.secrets\crm-sheets-reader.json` in your user folder. Treat it like a password |
| Log | `%LOCALAPPDATA%\GekkoCRM\sheet-sync.log` (row numbers and counts, no contact details) |
| Trial run | `npm run sync:sheets -- --dry-run` |
| Pause | `Disable-ScheduledTask "GekkoCRM Sheet Sync"` in PowerShell |

## Still to do

- [ ] Add the Resend details to `supabase/functions/.env`, so new leads send an email.
- [ ] Submit a test on the website with `?gclid=test123` in the address, and check it arrives as **Google Ads**.
- [x] Older Facebook leads imported (108 people from 109 rows; the row marked "DELETE" was left out).
- [ ] Check that auto-tagging is on in Google Ads.
- [ ] Later: host the CRM (see [deployment.md](deployment.md)) and run the sync there, so it doesn't depend on this computer.
