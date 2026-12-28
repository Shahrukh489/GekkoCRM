// Runtime-neutral (Deno + Node) validation for public lead submissions, unit-tested with Vitest.
import { normalizePhone } from './phone.ts';

export const FORM_TYPES = ['contact', 'demo', 'consultation', 'quote', 'service', 'landing', 'booking'] as const;
export type FormType = (typeof FORM_TYPES)[number];

export const CONSENT_TYPES = ['marketing_email', 'sms', 'phone', 'ad_user_data', 'ad_personalization', 'analytics', 'terms'] as const;

const ATTRIBUTION_KEYS = [
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term',
  'gclid', 'gbraid', 'wbraid', 'fbclid', 'landing_page', 'referrer', 'timestamp',
] as const;

export interface Touch {
  utm_source?: string; utm_medium?: string; utm_campaign?: string; utm_content?: string; utm_term?: string;
  gclid?: string; gbraid?: string; wbraid?: string; fbclid?: string;
  landing_page?: string; referrer?: string; timestamp?: string;
}

export interface NormalizedLead {
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  phone_e164: string | null;
  phone_country: string | null;
  phone_ext: string | null;
  business_name: string | null;
  website: string | null;
  industry: string | null;
  requested_service: string | null;
  budget: string | null;
  estimated_value_cents: number | null;
  message: string | null;
  form_name: string | null;
  form_type: FormType | null;
  source: 'website';
  landing_page: string | null;
  referrer: string | null;
  idempotency_key: string | null;
  attribution: { first_touch?: Touch; last_touch?: Touch };
  consent: Partial<Record<(typeof CONSENT_TYPES)[number], boolean>>;
  consent_text: string | null;
}

export type ValidationResult =
  | { ok: true; data: NormalizedLead }
  | { ok: false; kind: 'invalid'; errors: Record<string, string> }
  | { ok: false; kind: 'spam'; reason: string };

export interface ValidationOptions {
  now?: number;
  minFillSeconds?: number;
  maxLinksInMessage?: number;
}

const LIMITS: Record<string, number> = {
  first_name: 100, last_name: 100, email: 254, business_name: 200, website: 500, industry: 100,
  requested_service: 200, budget: 100, message: 5000, form_name: 200, landing_page: 2000, referrer: 2000,
  consent_text: 2000,
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const IDEMPOTENCY_RE = /^[A-Za-z0-9_-]{8,128}$/;
const HONEYPOT_FIELDS = ['_hp', 'website_url_confirm', 'fax'];

function str(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  // strip control characters (keep newlines/tabs)
  const s = String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  return s.length ? s : null;
}

export function normalizeUrl(v: string | null): string | null {
  if (!v) return null;
  const candidate = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(candidate);
    if (!['http:', 'https:'].includes(u.protocol) || !u.hostname.includes('.')) return null;
    return u.toString().replace(/\/$/, '');
  } catch {
    return null;
  }
}

/** Lower bound of a budget string such as "$2,000 – $5,000", "5k+", "1500" → cents. */
export function parseBudgetCents(budget: string | null): number | null {
  if (!budget) return null;
  const matches = [...budget.replace(/,/g, '').matchAll(/(\d+(?:\.\d+)?)\s*(k|m)?/gi)];
  const values = matches
    .map(([, n, unit]) => Number(n) * (unit?.toLowerCase() === 'k' ? 1_000 : unit?.toLowerCase() === 'm' ? 1_000_000 : 1))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (!values.length) return null;
  return Math.round(Math.min(...values) * 100);
}

function splitName(full: string | null): [string | null, string | null] {
  if (!full) return [null, null];
  const parts = full.split(/\s+/);
  return [parts[0] ?? null, parts.length > 1 ? parts.slice(1).join(' ') : null];
}

function cleanTouch(v: unknown): Touch | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out: Touch = {};
  for (const key of ATTRIBUTION_KEYS) {
    const val = str((v as Record<string, unknown>)[key]);
    if (val) out[key] = val.slice(0, key === 'landing_page' || key === 'referrer' ? 2000 : 500);
  }
  if (out.timestamp && Number.isNaN(Date.parse(out.timestamp))) delete out.timestamp;
  return Object.keys(out).length ? out : undefined;
}

function countLinks(s: string): number {
  return (s.match(/https?:\/\/|www\./gi) ?? []).length;
}

export function validateLeadSubmission(body: unknown, opts: ValidationOptions = {}): ValidationResult {
  const now = opts.now ?? Date.now();
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, kind: 'invalid', errors: { body: 'Expected a JSON object' } };
  }
  const b = body as Record<string, unknown>;

  // --- spam checks (silent rejection) ---
  for (const f of HONEYPOT_FIELDS) {
    if (str(b[f])) return { ok: false, kind: 'spam', reason: 'honeypot' };
  }
  const renderedAt = Number(b._t);
  if (b._t !== undefined && Number.isFinite(renderedAt) && renderedAt > 0) {
    const elapsed = (now - renderedAt) / 1000;
    if (elapsed < (opts.minFillSeconds ?? 3)) return { ok: false, kind: 'spam', reason: 'too_fast' };
  }

  const errors: Record<string, string> = {};
  const get = (k: string, ...aliases: string[]) => {
    for (const key of [k, ...aliases]) {
      const v = str(b[key]);
      if (v) {
        if (v.length > (LIMITS[k] ?? 500)) errors[k] = `Must be at most ${LIMITS[k] ?? 500} characters`;
        return v;
      }
    }
    return null;
  };

  let first_name = get('first_name', 'firstName', 'fname');
  let last_name = get('last_name', 'lastName', 'lname');
  if (!first_name && !last_name) [first_name, last_name] = splitName(get('first_name', 'name', 'full_name', 'fullName'));

  const emailRaw = get('email', 'email_address');
  const email = emailRaw ? emailRaw.toLowerCase() : null;
  if (email && !EMAIL_RE.test(email)) errors.email = 'Enter a valid email address';

  // A bad phone number never rejects a lead: it is saved as entered and flagged in the CRM.
  const phone = (str(b.phone) ?? str(b.phone_number) ?? str(b.tel))?.slice(0, 200) ?? null;
  const parsedPhone = normalizePhone(phone, str(b.phone_country) ?? str(b.country), str(b.phone_ext));

  if (!email && !phone) errors.email = 'An email address or phone number is required';

  const websiteRaw = get('website', 'business_website', 'url');
  const website = normalizeUrl(websiteRaw);
  if (websiteRaw && !website) errors.website = 'Enter a valid website address';

  const message = get('message', 'comments', 'details');
  if (message && countLinks(message) > (opts.maxLinksInMessage ?? 3)) {
    return { ok: false, kind: 'spam', reason: 'too_many_links' };
  }

  const formTypeRaw = get('form_type');
  const form_type = formTypeRaw && (FORM_TYPES as readonly string[]).includes(formTypeRaw) ? (formTypeRaw as FormType) : null;

  const keyRaw = str(b.idempotency_key);
  if (keyRaw && !IDEMPOTENCY_RE.test(keyRaw)) errors.idempotency_key = 'Invalid idempotency key';

  const budget = get('budget', 'estimated_budget');

  const consent: NormalizedLead['consent'] = {};
  if (b.consent && typeof b.consent === 'object' && !Array.isArray(b.consent)) {
    for (const c of CONSENT_TYPES) {
      const v = (b.consent as Record<string, unknown>)[c];
      if (typeof v === 'boolean') consent[c] = v;
    }
  }

  const attr = (b.attribution && typeof b.attribution === 'object' ? b.attribution : {}) as Record<string, unknown>;

  const data: NormalizedLead = {
    first_name,
    last_name,
    email,
    ...parsedPhone,
    business_name: get('business_name', 'company', 'businessName', 'company_name'),
    website,
    industry: get('industry'),
    requested_service: get('requested_service', 'service', 'services', 'interest'),
    budget,
    estimated_value_cents: parseBudgetCents(budget),
    message,
    form_name: get('form_name'),
    form_type,
    source: 'website', // the public endpoint can never claim another source
    landing_page: get('landing_page'),
    referrer: get('referrer'),
    idempotency_key: keyRaw,
    attribution: { first_touch: cleanTouch(attr.first_touch), last_touch: cleanTouch(attr.last_touch) },
    consent,
    consent_text: get('consent_text'),
  };

  if (Object.keys(errors).length) return { ok: false, kind: 'invalid', errors };
  return { ok: true, data };
}

/** Parse a comma separated allow-list. Supports exact origins and "*.example.com" wildcards. */
export function isOriginAllowed(origin: string | null, allowList: string | undefined): boolean {
  if (!origin) return true; // server-to-server / same-origin form posts without Origin
  const entries = (allowList ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!entries.length) return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  let host: string;
  try {
    host = new URL(origin).hostname;
  } catch {
    return false;
  }
  return entries.some((e) => {
    if (e === origin) return true;
    if (e.startsWith('*.')) return host.endsWith(e.slice(1)) || host === e.slice(2);
    return false;
  });
}
