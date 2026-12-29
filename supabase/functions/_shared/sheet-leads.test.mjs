import { describe, expect, it } from 'vitest';
import { parseSheet } from './sheet-leads.mjs';

const since = new Date('2026-06-01T00:00:00Z');
const FB = ['id', 'created_time', 'ad_name', 'campaign_name', 'form_name', 'is_organic', 'platform', 'what_would_be_a_good_date_and_time_to_talk?', 'email', 'full_name', 'phone', 'company_name', 'lead_status'];
const fb = (o) => FB.map((h) => ({ id: 'l:1', created_time: '2026-06-02T10:00:00-05:00', platform: 'fb', is_organic: 'false', email: 'Jane@Example.com', full_name: 'Jane Q Doe', phone: 'p:+15550001111', ...o })[h] ?? '');
const WEB = ['Request ID', 'Submitted At', 'Full Name', 'Business Name', 'Email', 'Phone', 'Industry', 'Current Website', 'Business Description', 'Request Details'];
const web = (details, email = 'sam@example.com') => ['req-1', '2026-06-02T10:00:00Z', 'Sam Lee', 'Lee Co', email, '', '', 'leeco.com', 'We fix roofs', details];

describe('parseSheet', () => {
  it('maps a Facebook lead', () => {
    const { leads } = parseSheet('facebook', [FB, fb({ platform: 'ig', campaign_name: 'Promo', ad_name: 'Ad 1' })], since);
    expect(leads[0].payload).toMatchObject({
      first_name: 'Jane', last_name: 'Q Doe', email: 'jane@example.com', phone: '+15550001111', source: 'meta',
      idempotency_key: 'sheet-facebook-l:1', attribution: { first_touch: { utm_source: 'instagram', utm_campaign: 'Promo', utm_content: 'Ad 1' } },
    });
  });

  it('parses phone numbers, and keeps ones it cannot confirm', () => {
    const phone = (v) => parseSheet('facebook', [FB, fb({ email: '', phone: v })], since).leads[0].payload;
    expect(phone('p:+18327572651')).toMatchObject({ phone: '+18327572651', phone_e164: '+18327572651', phone_country: 'US' });
    expect(phone('p:09303421128')).toMatchObject({ phone: '09303421128', phone_e164: null });
  });

  it('finds columns by name, whatever their order', () => {
    const { leads } = parseSheet('facebook', [[...FB].reverse(), fb({}).reverse()], since);
    expect(leads[0].payload.email).toBe('jane@example.com');
  });

  it('maps a website lead and lists only the answered questions', () => {
    const { leads } = parseSheet('website', [WEB, web('{"services":["SEO","Ads"],"has_logo":true,"has_content":false,"colors":null,"attribution":{}}')], since);
    expect(leads[0].payload).toMatchObject({ source: 'website', website: 'https://leeco.com', requested_service: 'SEO, Ads', message: 'We fix roofs\nservices: SEO, Ads\nhas logo: yes' });
  });

  it.each(['{"attribution":{"gclid":"G1"}}', '{"attribution":{"first_touch":{"gclid":"G1"},"last_touch":{"utm_source":"x"}}}'])('labels Google Ads clicks: %s', (d) => {
    const { payload } = parseSheet('website', [WEB, web(d)], since).leads[0];
    expect(payload.source).toBe('google_ads');
    expect(payload.attribution.first_touch.gclid).toBe('G1');
  });

  it('recovers ad parameters from the site\'s own addresses, but not from other sites', () => {
    const touch = (referrer) => web(JSON.stringify({ attribution: { first_touch: { landing_page: '/website-development', referrer } } }));
    const own = parseSheet('website', [WEB, touch('https://www.gekko-ai.com/?gclid=G1&utm_campaign=Spring')], since).leads[0].payload;
    expect(own.source).toBe('google_ads');
    expect(own.attribution.first_touch).toMatchObject({ gclid: 'G1', utm_campaign: 'Spring', landing_page: '/website-development' });
    const other = parseSheet('website', [WEB, touch('https://other.com/?gclid=G1')], since).leads[0].payload;
    expect(other.source).toBe('website');
  });

  it('keeps the lead when the details are not valid JSON', () => {
    expect(parseSheet('website', [WEB, web('oops')], since).leads[0].payload.email).toBe('sam@example.com');
  });

  it('skips old and blank rows, and reports bad ones without stopping', () => {
    const r = parseSheet('facebook', [FB, fb({ created_time: '2026-05-01T00:00:00Z' }), [], fb({ email: 'x', phone: '' }), fb({ created_time: '?' }), fb({ id: '' }), fb({ id: 'l:2' })], since);
    expect(r.older).toBe(1);
    expect(r.problems.map((p) => p.row)).toEqual([4, 5, 6]);
    expect(r.leads.map((l) => l.row)).toEqual([7]);
  });

  it('stops with a clear message when a needed column is gone', () => {
    expect(() => parseSheet('facebook', [['id', 'email']], since)).toThrow('missing column(s): created_time');
  });
});
