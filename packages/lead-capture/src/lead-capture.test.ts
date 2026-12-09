// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanUrl, getAttribution, recordTouch } from './attribution';
import { serializeForm } from './form-data';
import { init, submitLead } from './index';

describe('attribution', () => {
  beforeEach(() => localStorage.clear());

  it('keeps first touch and updates last touch on new campaigns', () => {
    recordTouch(localStorage, 'https://geckoai.com/?utm_source=google&utm_campaign=a&gclid=G1', '', new Date('2026-01-01'));
    recordTouch(localStorage, 'https://geckoai.com/pricing', 'https://geckoai.com/', new Date('2026-01-02')); // internal nav
    recordTouch(localStorage, 'https://geckoai.com/?fbclid=F1&utm_source=facebook', '', new Date('2026-01-03'));
    const a = getAttribution(localStorage, {});
    expect(a.first_touch).toMatchObject({ utm_source: 'google', gclid: 'G1', utm_campaign: 'a' });
    expect(a.last_touch).toMatchObject({ utm_source: 'facebook', fbclid: 'F1' });
  });

  it('treats an external referrer as a touch and strips private query params', () => {
    recordTouch(localStorage, 'https://geckoai.com/contact?email=me@x.com&utm_medium=cpc', 'https://www.bing.com/search?q=web+design');
    const a = getAttribution(localStorage, {});
    expect(a.first_touch.referrer).toBe('https://www.bing.com/search');
    expect(a.first_touch.landing_page).toBe('https://geckoai.com/contact?utm_medium=cpc');
    expect(cleanUrl('https://x.com/a?token=secret')).toBe('https://x.com/a');
  });
});

describe('form serialisation', () => {
  it('collects values, consent checkboxes and skips honeypot/passwords', () => {
    document.body.innerHTML = `<form>
      <input name="name" value="Ana Diaz"><input name="email" value="ana@x.com">
      <input type="password" name="password" value="secret">
      <input type="checkbox" name="consent_marketing" checked>
      <input type="checkbox" name="consent_sms">
      <input type="radio" name="service" value="Web" checked><input type="radio" name="service" value="AI">
      <input name="_hp" value="">
    </form>`;
    const data = serializeForm(document.querySelector('form')!);
    expect(data).toEqual({ name: 'Ana Diaz', email: 'ana@x.com', service: 'Web', consent: { marketing_email: true, sms: false } });
  });
});

describe('submitLead', () => {
  const gtag = vi.fn();
  beforeEach(() => {
    gtag.mockReset();
    (window as unknown as { gtag: typeof gtag }).gtag = gtag;
    init({ endpoint: 'https://crm.test/functions/v1/lead-submit', gadsSendTo: 'AW-1/abc', timeoutMs: 1000 });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('fires the Google Ads conversion only after the CRM records the lead', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, recorded: true, submission_id: 'sub-1' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const r = await submitLead({ email: 'a@b.co' }, { idempotencyKey: 'key-12345678' });
    expect(r.recorded).toBe(true);
    expect(gtag).toHaveBeenCalledWith('event', 'conversion', { send_to: 'AW-1/abc', transaction_id: 'sub-1' });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({ email: 'a@b.co', idempotency_key: 'key-12345678' });
    expect(body.attribution.first_touch).toBeDefined();
  });

  it('does not fire a conversion for rejected, invalid or failed submissions', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, recorded: false }), { status: 200 })));
    expect((await submitLead({ email: 'a@b.co' })).recorded).toBe(false);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: false, fields: { email: 'bad' } }), { status: 422 })));
    expect((await submitLead({ email: 'x' })).fields).toEqual({ email: 'bad' });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    expect((await submitLead({ email: 'a@b.co' })).status).toBe(0);
    expect(gtag).not.toHaveBeenCalled();
  });

  it('retries a server error once with the same idempotency key', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('{}', { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, recorded: true, submission_id: 's' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await submitLead({ email: 'a@b.co' }, { idempotencyKey: 'same-key-123' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.map((c) => c[1].headers['Idempotency-Key'])).toEqual(['same-key-123', 'same-key-123']);
  });
});
