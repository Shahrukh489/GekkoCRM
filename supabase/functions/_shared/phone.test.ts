import { describe, expect, it } from 'vitest';
import { formatPhone, normalizePhone, phoneDraft, phoneFromDraft, phoneSearchDigits, phoneView, toCountry, typePhone } from './phone';

describe('normalizePhone and display', () => {
  it.each([
    ['US with dashes', '832-757-2651', null, '+18327572651', 'US', '(832) 757-2651'],
    ['US without dashes', '8327572651', null, '+18327572651', 'US', '(832) 757-2651'],
    ['US with +1', '+1 832 757 2651', null, '+18327572651', 'US', '(832) 757-2651'],
    ['Canada', '416-555-0123', null, '+14165550123', 'CA', '(416) 555-0123'],
    ['UK with +44', '+44 20 7946 0958', null, '+442079460958', 'GB', '+44 20 7946 0958'],
    ['UK selected', '020 7946 0958', 'GB', '+442079460958', 'GB', '+44 20 7946 0958'],
    ['"+" wins over the selected country', '+44 20 7946 0958', 'US', '+442079460958', 'GB', '+44 20 7946 0958'],
    ['Mexico with +52', '+52 55 5123 4567', null, '+525551234567', 'MX', '+52 55 5123 4567'],
    ['Mexico selected', '55 5123 4567', 'MX', '+525551234567', 'MX', '+52 55 5123 4567'],
    ['Iran selected', '09303421128', 'IR', '+989303421128', 'IR', '+98 930 342 1128'],
  ])('%s', (_, raw, country, e164, detected, display) => {
    const p = normalizePhone(raw, country);
    expect(p).toEqual({ phone: raw, phone_e164: e164, phone_country: detected, phone_ext: null });
    expect(phoneView(p)).toEqual({ text: display, href: `tel:${e164}`, flagged: false });
  });

  it('keeps extensions apart from the number', () => {
    const p = normalizePhone('832-757-2651 ext. 204');
    expect(p).toMatchObject({ phone: '832-757-2651 ext. 204', phone_e164: '+18327572651', phone_ext: '204' });
    expect(phoneView(p)).toMatchObject({ text: '(832) 757-2651 ext. 204', href: 'tel:+18327572651' });
    expect(formatPhone(normalizePhone('+44 20 7946 0958', null, 'x12'))).toBe('+44 20 7946 0958 ext. 12');
  });

  it.each([null, undefined, '', '   '])('treats %j as empty, not flagged', (raw) => {
    expect(normalizePhone(raw).phone).toBeNull();
    expect(phoneView({ phone: raw })).toBeNull();
    expect(formatPhone({ phone: raw })).toBe('');
  });

  it.each([
    ['Iranian number, no country', '09303421128', null],
    ['Jamaican or Indian digits that merely fit +1', '8765432109', null],
    ['unassigned US area code', '555-222-3333', null],
    ['too short', '12', null],
    ['wrong for the selected country', '8327572651', 'GB'],
    ['bad "+" number', '+44 12', null],
  ])('flags instead of guessing: %s', (_, raw, country) => {
    const p = normalizePhone(raw, country);
    expect(p).toMatchObject({ phone: raw, phone_e164: null });
    expect(phoneView(p)).toEqual({ text: raw, href: null, flagged: true });
  });

  it('formats records that have not been converted yet', () => {
    expect(formatPhone({ phone: '8327572651' })).toBe('(832) 757-2651');
  });
});

describe('phone input', () => {
  const type = (s: string, country = 'US') => [...s].reduce((d, c) => typePhone(d, d.text + c), { text: '', country });

  it('formats while typing and follows a typed country code', () => {
    expect(type('8327572651')).toEqual({ text: '(832) 757-2651', country: 'US' });
    expect(type('+442079460958')).toEqual({ text: '+44 20 7946 0958', country: 'GB' });
    expect(type('02079460958', 'GB').text).toBe('020 7946 0958');
  });
  it('lets characters be deleted and extensions be typed', () => {
    expect(typePhone({ text: '(832)', country: 'US' }, '(832').text).toBe('(832');
    expect(phoneFromDraft(type('8327572651 ext. 204')).fields).toMatchObject({ phone_e164: '+18327572651', phone_ext: '204' });
  });
  it('explains an invalid number', () => {
    expect(phoneFromDraft({ text: '09303421128', country: 'US' }).error).toBe('Not a valid phone number for the selected country (United States).');
    expect(phoneFromDraft({ text: '+44 12', country: 'GB' }).error).toMatch(/international/);
  });
  it('fixes a flagged number by country and keeps the original', () => {
    const lead = normalizePhone('09303421128');
    const draft = phoneDraft(lead);
    expect(draft).toEqual({ text: '09303421128', country: 'US' });
    expect(phoneFromDraft(draft, lead)).toEqual({ fields: {} }); // other edits still save
    expect(phoneFromDraft({ ...draft, country: 'IR' }, lead).fields)
      .toEqual({ phone: '09303421128', phone_e164: '+989303421128', phone_country: 'IR', phone_ext: null });
  });
  it('changes nothing when untouched, and clears when emptied', () => {
    const uk = normalizePhone('+442079460958');
    expect(phoneFromDraft(phoneDraft(uk), uk)).toEqual({ fields: {} });
    expect(phoneFromDraft({ text: '', country: 'GB' }, uk).fields).toEqual({ phone: null, phone_e164: null, phone_country: null, phone_ext: null });
  });
});

describe('lookups', () => {
  it.each(['8327572651', '832-757-2651', '(832) 757-2651', '+1 832 757 2651', '(832) 757-2651 ext. 204'])('searches %s by digits', (q) => {
    expect('18327572651').toContain(phoneSearchDigits(q));
  });
  it('drops the leading zero of national numbers and ignores ordinary words', () => {
    expect('442079460958').toContain(phoneSearchDigits('020 7946 0958'));
    expect(phoneSearchDigits('Studio 54')).toBeNull();
    expect(phoneSearchDigits('12')).toBeNull();
  });
  it('reads country codes and names', () => {
    expect([toCountry('gb'), toCountry('Iran'), toCountry('USA'), toCountry('Atlantis'), toCountry(5)]).toEqual(['GB', 'IR', 'US', null, null]);
  });
});
