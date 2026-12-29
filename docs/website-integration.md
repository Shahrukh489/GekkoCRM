# Connecting the GeckoAI website

The website keeps its design and behaviour. Two additions route every lead form into the CRM:

## 1. Add the script once (site-wide, before `</body>`)

```html
<script src="https://crm.YOURDOMAIN.com/gecko-leads.js"
  data-endpoint="https://YOUR-PROJECT.supabase.co/functions/v1/lead-submit"
  data-gads-send-to="AW-XXXXXXXXX/XXXXXXXXXXXX"
  defer></script>
```

| Attribute | Purpose |
|---|---|
| `data-endpoint` | Required. The `lead-submit` Edge Function URL. |
| `data-gads-send-to` | Optional. Your existing Google Ads conversion `send_to`. The conversion fires **only after the CRM confirms the lead was saved**, with `transaction_id` set to the submission ID so Google de-duplicates. |
| `data-require-consent="true"` | Optional. Keeps attribution in memory until your cookie banner calls `GeckoLeads.grantConsent()`. |

On every page view the script records first-touch and last-touch attribution in first-party `localStorage`
(90 days): UTM source, medium, campaign, content and term; `gclid`, `gbraid`, `wbraid` and `fbclid`; the landing
page and external referrer. It keeps only marketing parameters from URLs and drops anything else, such as emails or
tokens.

## 2. Mark each lead form

```html
<form data-gecko-form="quote" data-gecko-form-name="Website quote request">
  <input name="name"> <input name="email" type="email"> <input name="phone">
  <input name="company"> <input name="website"> <select name="service">…</select>
  <select name="budget">…</select> <textarea name="message"></textarea>
  <label><input type="checkbox" name="consent_marketing"> Email me tips and offers</label>
  <button type="submit">Send</button>
</form>
```

- `data-gecko-form`: one of `contact`, `demo`, `consultation`, `quote`, `service`, `landing`, `booking`. The demo, consultation, quote and booking forms score higher.
- Field names are matched loosely: `name` / `first_name` + `last_name`, `email`, `phone`, `company` / `business_name`,
  `website`, `industry`, `service` / `requested_service`, `budget`, `message`.
- Phone numbers: add an optional `phone_country` field (2-letter code or country name) if visitors choose a country, and
  `phone_ext` for an extension. Numbers without either are read as U.S. numbers unless they start with `+`. A number that
  cannot be confirmed never blocks the lead: it is saved as typed and marked "Check number" in the CRM.
- Consent checkboxes: `consent_marketing`, `consent_sms`, `consent_phone`, `consent_terms`, `consent_ads`.
  Checked and unchecked states are both recorded with a timestamp.
- Optional: `data-gecko-success-redirect="/thank-you"` and `data-gecko-success-message="…"`.
- Events: `gecko:success` and `gecko:error` bubble from the form. `dataLayer` receives `gecko_lead_recorded` for GTM.

The script adds a hidden honeypot field, records when the form was rendered (fast bot submissions are dropped
silently), and generates one idempotency key per form fill. Double-clicks and retries create exactly one lead.

## 3. Remove the old conversion trigger

Remove any Google Ads conversion that fires on button click or form submit, or GTM's generic "form submission"
trigger for these forms. Otherwise conversions are counted for failed or spam submissions. Replace GTM triggers with
the `gecko_lead_recorded` custom event if you use GTM.

## React / Next.js sites

```ts
import { init, submitLead } from '@geckoai/lead-capture';
init({ endpoint: process.env.NEXT_PUBLIC_LEAD_ENDPOINT!, gadsSendTo: 'AW-…/…' });
const result = await submitLead(values, { formType: 'demo', formName: 'Book a demo', idempotencyKey });
if (result.ok) showThankYou(); else showErrors(result.fields);
```

## Allowed origins

Set the `LEAD_ALLOWED_ORIGINS` secret to the site's origins, for example
`https://gekko-ai.com,https://www.gekko-ai.com` (or `*.gekko-ai.com`). Requests from other origins get a 403.

## What happens on submit

1. Origin, size, rate-limit (10 per IP per hour by default, plus a global cap), honeypot, timing and validation checks run.
2. `ingest_lead_submission` runs in a single transaction. A repeated idempotency key returns the original result.
   The same email updates the existing lead without overwriting curated data. A matching phone with a different email
   creates a new lead flagged as a possible duplicate.
3. The first touch is stored once and the last touch on every submission. Consent is recorded. A timeline entry, a
   follow-up task (due in 15 minutes by default) and in-app notifications are created, plus an admin email if Resend
   is configured.
4. The response includes `recorded: true` only for saved leads. Spam gets a generic `ok` without `recorded`, so no
   conversion fires.
