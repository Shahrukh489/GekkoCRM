import { describe, expect, it } from 'vitest';
import { formatMoney, isoToLocalInput, localInputToIso, parseMoneyToCents, percentChange, readableDates } from './format';
import { resolveRange } from './date-ranges';
import { importedPhone, mapHeader, parseLeadCsv, sanitizeCell, toCsv } from './csv';
import { dealContractValue, positionBetween, weightedValue } from './pipeline';
import { upsellReasons } from './upsell';
import { allZones, zoneAbbreviation, zoneLabel } from './time-zones';

describe('money', () => {
  it('formats cents and parses input without float drift', () => {
    expect(formatMoney(149900)).toBe('$1,499');
    expect(formatMoney(14950)).toBe('$149.50');
    expect(formatMoney(null)).toBe('—');
    expect(parseMoneyToCents('1,234.56')).toBe(123456);
    expect(parseMoneyToCents('$0.29')).toBe(29);
    expect(parseMoneyToCents('')).toBeNull();
    expect(parseMoneyToCents('-5')).toBeNull();
  });
  it('computes period comparisons without inventing a baseline', () => {
    expect(percentChange(15, 10)).toBe(0.5);
    expect(percentChange(5, 0)).toBeNull();
    expect(percentChange(0, 0)).toBe(0);
    expect(percentChange(null, 4)).toBeNull();
  });
});

describe('time zones', () => {
  it('names zones the same way all year', () => {
    expect(zoneAbbreviation('America/Chicago')).toBe('CT');
    expect(zoneLabel('America/Chicago')).toBe('Central Time (CT)');
    expect(zoneLabel('UTC')).toBe('UTC');
    expect(zoneLabel('Asia/Karachi')).toContain('Asia/Karachi');
    expect(allZones('Asia/Karachi')[0]).toBe('America/Chicago');
    expect(new Set(allZones('Asia/Karachi')).size).toBe(allZones('Asia/Karachi').length);
  });
  it('makes raw timestamps in text readable and leaves other text alone', () => {
    expect(readableDates('Good time to talk: 2026-12-29T01:00:00+0000', 'America/New_York'))
      .toMatch(/^Good time to talk: Mon, Dec 28, 2026, 8:00\sPM ET$/);
    expect(readableDates('Good time to talk: Jun 9, 2026 at 10:15 AM EDT', 'America/Chicago')).toMatch(/^Good time to talk: Tue, Jun 9, 2026, 9:15\sAM CT$/);
    expect(readableDates('Good time to talk: May 12, 2026 at 11:30 AM CDT', 'America/Chicago')).toMatch(/^Good time to talk: Tue, May 12, 2026, 11:30\sAM CT$/);
    expect(readableDates('Call me at 10 AM CDT', 'America/Chicago')).toBe('Call me at 10 AM CDT');
    expect(readableDates('2026-99-99T01:00:00Z', 'America/New_York')).toBe('2026-99-99T01:00:00Z');
  });
  it('round-trips datetime-local values through UTC', () => {
    const iso = localInputToIso('2026-07-04T09:30', 'America/New_York');
    expect(iso).toBe('2026-07-04T13:30:00.000Z');
    expect(isoToLocalInput(iso, 'America/New_York')).toBe('2026-07-04T09:30');
  });
  it('resolves "today" and "last month" in the user time zone', () => {
    const now = new Date('2026-03-01T03:00:00Z'); // still Feb 28 in New York
    const today = resolveRange('today', 'America/New_York', now);
    expect(today.from.toISOString()).toBe('2026-02-28T05:00:00.000Z');
    expect(today.to.toISOString()).toBe('2026-03-01T05:00:00.000Z');
    const last = resolveRange('last_month', 'America/New_York', now);
    expect(last.from.toISOString()).toBe('2026-01-01T05:00:00.000Z');
    expect(last.to.toISOString()).toBe('2026-02-01T05:00:00.000Z');
  });
  it('handles DST transitions', () => {
    const r = resolveRange('7d', 'America/New_York', new Date('2026-03-10T16:00:00Z'));
    expect(r.from.toISOString()).toBe('2026-03-04T05:00:00.000Z'); // EST
    expect(r.to.toISOString()).toBe('2026-03-11T04:00:00.000Z'); // EDT
  });
});

describe('csv', () => {
  it('neutralises formula injection', () => {
    expect(sanitizeCell('=HYPERLINK("x")')).toBe(`'=HYPERLINK("x")`);
    expect(sanitizeCell(['a', 'b'])).toBe('a; b');
    expect(toCsv([{ a: '+1 555', b: 2 }], [{ key: 'a', header: 'A' }, { key: 'b', header: 'B' }])).toBe("A,B\r\n'+1 555,2");
  });
  it('maps common header variants and validates rows', () => {
    expect(mapHeader('Company Name')).toBe('business_name');
    expect(mapHeader('E-mail')).toBe('email');
    expect(mapHeader('first_name')).toBe('first_name');
    const { rows, unmapped } = parseLeadCsv('\uFEFFFirst Name,E-mail,Company,Tags,Favorite color\nAna,ANA@X.COM,Acme,"vip; q1",blue\n,bad-email,,,\n');
    expect(unmapped).toEqual(['Favorite color']);
    expect(rows[0].values).toEqual({ first_name: 'Ana', email: 'ana@x.com', business_name: 'Acme', tags: ['vip', 'q1'] });
    expect(rows[1].error).toBe('Invalid email');
  });
});

describe('imported phones', () => {
  it('uses the row country, and flags rather than rejects', () => {
    const { rows } = parseLeadCsv('Phone number,Country\n020 7946 0958,United Kingdom\n832-757-2651 x204,\n09303421128,\n');
    expect(rows.map((r) => r.error)).toEqual([undefined, undefined, undefined]);
    expect(rows.map((r) => importedPhone(r.values).phone_e164)).toEqual(['+442079460958', '+18327572651', null]);
  });
});

describe('pipeline', () => {
  it('places cards between neighbours', () => {
    expect(positionBetween([], 0)).toBe(1);
    expect(positionBetween([1, 2], 0)).toBe(0);
    expect(positionBetween([1, 2], 1)).toBe(1.5);
    expect(positionBetween([1, 2], 2)).toBe(3);
  });
  it('weights deals by override or stage probability', () => {
    const d = { value_cents: 100_000, mrr_cents: 10_000, probability: null };
    expect(dealContractValue(d)).toBe(220_000);
    expect(weightedValue(d, 50)).toBe(110_000);
    expect(weightedValue({ ...d, probability: 10 }, 50)).toBe(22_000);
  });
});

describe('upsell', () => {
  it('suggests a care plan for live sites without recurring revenue', () => {
    expect(upsellReasons({ status: 'active', project_status: 'published', monthly_price_cents: 0, services: [] })).toHaveLength(2);
    expect(upsellReasons({ status: 'churned', project_status: 'published', monthly_price_cents: 0 })).toEqual([]);
    expect(upsellReasons({ status: 'active', project_status: 'development', monthly_price_cents: 14900,
      services: [{ billing: 'month', status: 'active' }] })).toEqual([]);
  });
});
