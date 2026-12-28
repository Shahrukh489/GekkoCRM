// Turns Google Sheet rows into payloads for the ingest_lead_submission database function.
import { normalizePhone } from '../../supabase/functions/_shared/phone.ts';
import { normalizeUrl } from '../../supabase/functions/_shared/lead-validation.ts';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TOUCH_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'gbraid', 'wbraid', 'fbclid', 'landing_page', 'referrer', 'timestamp'];

const AD_KEYS = TOUCH_KEYS.filter((k) => k.startsWith('utm_') || k.endsWith('clid') || k.endsWith('braid'));
const SITE = 'https://gekko-ai.com';

const clean = (v, max = 200) => String(v ?? '').trim().slice(0, max) || null;
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function contact({ name, email, phone, business }) {
  const [first, ...rest] = (clean(name) ?? '').split(/\s+/);
  const mail = clean(email, 254)?.toLowerCase();
  const tel = clean(phone)?.replace(/^p:/, '');
  return {
    first_name: first || null,
    last_name: rest.join(' ') || null,
    email: mail && EMAIL_RE.test(mail) ? mail : null,
    ...normalizePhone(tel), // an unusable number is kept and flagged in the CRM
    business_name: clean(business),
  };
}

function cleanTouch(v) {
  if (!isObject(v)) return undefined;
  const out = {};
  for (const k of TOUCH_KEYS) if (typeof v[k] === 'string' && v[k].trim()) out[k] = v[k].trim().slice(0, 2000);
  if (out.timestamp && Number.isNaN(Date.parse(out.timestamp))) delete out.timestamp;
  return Object.keys(out).length ? out : undefined;
}

/** The site can record ad parameters only inside a page address, so recover them from its own URLs. */
function withUrlParams(touch) {
  if (!touch) return touch;
  const out = { ...touch };
  for (const address of [touch.landing_page, touch.referrer]) {
    if (!address || !URL.canParse(address, SITE)) continue;
    const url = new URL(address, SITE);
    if (url.hostname.replace(/^www\./, '') !== new URL(SITE).hostname) continue; // another site's tags are not our campaign
    for (const k of AD_KEYS) if (!out[k] && url.searchParams.get(k)) out[k] = url.searchParams.get(k).slice(0, 500);
  }
  return out;
}

function facebook(r) {
  const instagram = clean(r.platform) === 'ig';
  const time = clean(r['what_would_be_a_good_date_and_time_to_talk?']);
  const touch = cleanTouch({
    utm_source: instagram ? 'instagram' : 'facebook',
    utm_medium: String(r.is_organic).toLowerCase() === 'true' ? 'organic' : 'paid_social',
    utm_campaign: r.campaign_name, utm_content: r.ad_name, timestamp: r.created_time,
  });
  return {
    ...contact({ name: r.full_name, email: r.email, phone: r.phone, business: r.company_name }),
    message: time && `Good time to talk: ${time}`,
    form_name: clean(r.form_name) ?? 'Facebook lead form',
    source: 'meta',
    attribution: { first_touch: touch, last_touch: touch },
  };
}

function website(r) {
  let details = {};
  try {
    const parsed = JSON.parse(r['Request Details'] || '{}');
    if (isObject(parsed)) details = parsed;
  } catch { /* the contact details are still worth saving */ }
  const { attribution, ...answers } = details;
  const lines = Object.entries(answers)
    .filter(([, v]) => v !== null && v !== '' && v !== false && !(Array.isArray(v) && !v.length))
    .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v === true ? 'yes' : Array.isArray(v) ? v.join(', ') : isObject(v) ? JSON.stringify(v) : v}`);
  // Accept either { first_touch, last_touch } or one flat set of parameters.
  const flat = withUrlParams(cleanTouch(attribution));
  const first = withUrlParams(cleanTouch(attribution?.first_touch)) ?? flat;
  const last = withUrlParams(cleanTouch(attribution?.last_touch)) ?? flat ?? first;
  const fromGoogleAds = [first, last].some((t) => t?.gclid || t?.gbraid || t?.wbraid);
  return {
    ...contact({ name: r['Full Name'], email: r.Email, phone: r.Phone, business: r['Business Name'] }),
    industry: clean(r.Industry, 100),
    website: normalizeUrl(clean(r['Current Website'], 500)),
    requested_service: clean(Array.isArray(details.services) ? details.services.join(', ') : details.services),
    message: [clean(r['Business Description'], 2500), ...lines].filter(Boolean).join('\n').slice(0, 5000) || null,
    form_name: 'Website demo request',
    form_type: 'demo',
    source: fromGoogleAds ? 'google_ads' : 'website',
    attribution: { first_touch: first, last_touch: last },
  };
}

export const SHEETS = {
  facebook: { tab: 'Sheet1', id: 'id', time: 'created_time', required: ['full_name', 'email', 'phone'], map: facebook },
  website: { tab: 'Demo Requests', id: 'Request ID', time: 'Submitted At', required: ['Full Name', 'Email', 'Phone'], map: website },
};

/** values: rows from the Sheets API, header first. Only rows submitted at or after `since` are returned. */
export function parseSheet(kind, values, since) {
  const def = SHEETS[kind];
  const headers = (values[0] ?? []).map((h) => String(h).trim());
  const missing = [def.id, def.time, ...def.required].filter((h) => !headers.includes(h));
  if (missing.length) throw new Error(`${kind} sheet is missing column(s): ${missing.join(', ')}`);

  const leads = [];
  const problems = [];
  let older = 0;
  values.slice(1).forEach((cells, i) => {
    if (!cells.some((c) => String(c).trim())) return;
    const row = i + 2;
    const r = Object.fromEntries(headers.map((h, c) => [h, cells[c] ?? '']));
    const id = clean(r[def.id], 100);
    const time = Date.parse(r[def.time]);
    if (!id) return problems.push({ row, reason: 'no ID' });
    if (Number.isNaN(time)) return problems.push({ row, reason: 'unreadable date' });
    if (time < since.getTime()) return older++;
    const payload = def.map(r);
    if (!payload.email && !payload.phone) return problems.push({ row, reason: 'no email or phone' });
    leads.push({ row, payload: { ...payload, idempotency_key: `sheet-${kind}-${id}` } });
  });
  return { leads, problems, older };
}
