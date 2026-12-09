// Convert an HTML form into a lead submission payload.

const CONSENT_FIELDS: Record<string, string> = {
  consent_marketing: 'marketing_email', marketing_consent: 'marketing_email', consent_email: 'marketing_email',
  consent_sms: 'sms', sms_consent: 'sms', consent_phone: 'phone', consent_terms: 'terms', terms: 'terms',
  consent_ads: 'ad_user_data',
};

const SKIP = new Set(['_hp', 'g-recaptcha-response', 'cf-turnstile-response', 'password']);

export function serializeForm(form: HTMLFormElement): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const consent: Record<string, boolean> = {};
  const elements = Array.from(form.elements) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[];

  for (const el of elements) {
    const name = el.getAttribute('name');
    if (!name || el.disabled || SKIP.has(name) || el.type === 'password' || el.type === 'file') continue;
    const key = name.trim();

    if (CONSENT_FIELDS[key] && el instanceof HTMLInputElement && el.type === 'checkbox') {
      consent[CONSENT_FIELDS[key]] = el.checked;
      continue;
    }
    if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio') && !el.checked) continue;
    if (el instanceof HTMLSelectElement && el.multiple) {
      out[key] = Array.from(el.selectedOptions).map((o) => o.value).join(', ');
      continue;
    }
    const value = el.value?.trim();
    if (!value) continue;
    out[key] = out[key] ? `${out[key]}, ${value}` : value;
  }
  if (Object.keys(consent).length) out.consent = consent;
  return out;
}

export function newIdempotencyKey(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}
