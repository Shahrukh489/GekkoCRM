import { describe, expect, it } from 'vitest';
import { isOriginAllowed, normalizeUrl, parseBudgetCents, validateLeadSubmission } from './lead-validation';

const now = 1_800_000_000_000;

describe('validateLeadSubmission', () => {
  it('accepts a valid submission and normalises fields', () => {
    const r = validateLeadSubmission({
      name: 'Jane Q Doe', email: ' Jane@Example.COM ', company: 'Doe Dental', website: 'doedental.com',
      service: 'Website management', budget: '$2,000 - $5,000', form_type: 'quote', _t: now - 10_000,
      idempotency_key: 'abc12345-xyz', consent: { marketing_email: true, bogus: true, sms: 'yes' },
      attribution: { first_touch: { utm_source: 'google', gclid: 'G1', evil: 'x' } },
    }, { now });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data).toMatchObject({
      first_name: 'Jane', last_name: 'Q Doe', email: 'jane@example.com', business_name: 'Doe Dental',
      website: 'https://doedental.com', requested_service: 'Website management', estimated_value_cents: 200_000,
      form_type: 'quote', source: 'website', consent: { marketing_email: true },
    });
    expect(r.data.attribution.first_touch).toEqual({ utm_source: 'google', gclid: 'G1' });
  });

  it('requires an email or phone', () => {
    const r = validateLeadSubmission({ name: 'No Contact' }, { now });
    expect(r).toMatchObject({ ok: false, kind: 'invalid' });
  });

  it('parses the phone number, using the country chosen on the form', () => {
    const r = validateLeadSubmission({ phone: '09303421128', phone_country: 'IR' }, { now });
    expect(r.ok && r.data).toMatchObject({ phone: '09303421128', phone_e164: '+989303421128', phone_country: 'IR' });
  });

  it.each(['12', '09303421128', 'call me', '5'.repeat(300)])('saves and flags a bad phone instead of rejecting: %s', (phone) => {
    const r = validateLeadSubmission({ phone }, { now });
    expect(r.ok && r.data).toMatchObject({ phone: phone.slice(0, 200), phone_e164: null });
  });

  it('rejects a malformed email', () => {
    const r = validateLeadSubmission({ email: 'nope', phone: '12' }, { now });
    expect(r.ok).toBe(false);
    if (r.ok || r.kind !== 'invalid') throw new Error('expected invalid');
    expect(Object.keys(r.errors).sort()).toEqual(['email']);
  });

  it('flags the honeypot as spam', () => {
    expect(validateLeadSubmission({ email: 'a@b.co', _hp: 'x' }, { now })).toMatchObject({ ok: false, kind: 'spam', reason: 'honeypot' });
  });

  it('flags forms submitted faster than a human can type', () => {
    expect(validateLeadSubmission({ email: 'a@b.co', _t: now - 500 }, { now, minFillSeconds: 3 })).toMatchObject({ kind: 'spam', reason: 'too_fast' });
  });

  it('flags link-stuffed messages', () => {
    const msg = 'http://a.com http://b.com http://c.com http://d.com';
    expect(validateLeadSubmission({ email: 'a@b.co', message: msg }, { now })).toMatchObject({ kind: 'spam' });
  });

  it('never lets the public endpoint set the source', () => {
    const r = validateLeadSubmission({ email: 'a@b.co', source: 'meta' }, { now });
    expect(r.ok && r.data.source).toBe('website');
  });

  it('rejects over-long fields and bad idempotency keys', () => {
    const r = validateLeadSubmission({ email: 'a@b.co', message: 'x'.repeat(5001), idempotency_key: 'bad key!' }, { now });
    if (r.ok || r.kind !== 'invalid') throw new Error('expected invalid');
    expect(r.errors).toHaveProperty('message');
    expect(r.errors).toHaveProperty('idempotency_key');
  });

  it('strips control characters', () => {
    const r = validateLeadSubmission({ email: 'a@b.co', first_name: 'Bo\u0000b\u0007' }, { now });
    expect(r.ok && r.data.first_name).toBe('Bob');
  });

  it('ignores unknown form types', () => {
    const r = validateLeadSubmission({ email: 'a@b.co', form_type: '<script>' }, { now });
    expect(r.ok && r.data.form_type).toBeNull();
  });
});

describe('helpers', () => {
  it('parses budgets to the lower bound in cents', () => {
    expect(parseBudgetCents('$2,000 – $5,000')).toBe(200_000);
    expect(parseBudgetCents('5k+')).toBe(500_000);
    expect(parseBudgetCents('not sure')).toBeNull();
  });
  it('normalises URLs and rejects junk', () => {
    expect(normalizeUrl('example.com/')).toBe('https://example.com');
    expect(normalizeUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeUrl('localhost')).toBeNull();
  });
  it('enforces the origin allow-list', () => {
    expect(isOriginAllowed('https://geckoai.com', 'https://geckoai.com')).toBe(true);
    expect(isOriginAllowed('https://www.geckoai.com', '*.geckoai.com')).toBe(true);
    expect(isOriginAllowed('https://geckoai.com', '*.geckoai.com')).toBe(true);
    expect(isOriginAllowed('https://evilgeckoai.com', '*.geckoai.com')).toBe(false);
    expect(isOriginAllowed('https://evil.com', 'https://geckoai.com')).toBe(false);
    expect(isOriginAllowed('http://localhost:3000', '')).toBe(true);
    expect(isOriginAllowed('https://evil.com', '')).toBe(false);
  });
});
