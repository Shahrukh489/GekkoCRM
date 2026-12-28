// Phone numbers for the whole CRM (browser app, Edge Functions and Node scripts). All parsing and
// formatting is libphonenumber's; "max" metadata is needed for real validity checks, not just length.
import { AsYouType, getCountries, getCountryCallingCode, parsePhoneNumberFromString, type CountryCode, type PhoneNumber } from 'libphonenumber-js/max';

export const DEFAULT_COUNTRY = 'US';

export interface PhoneFields {
  /** Exactly as entered. */
  phone: string | null;
  /** Null when the number could not be confirmed: it is then shown with "Check number". */
  phone_e164: string | null;
  phone_country: string | null;
  phone_ext: string | null;
}
export type PhoneRecord = Partial<PhoneFields>;

const names = new Intl.DisplayNames(['en'], { type: 'region' });
export const COUNTRIES = getCountries()
  .map((code) => ({ code: code as string, name: names.of(code) ?? code, callingCode: getCountryCallingCode(code) as string }))
  .sort((a, b) => Number(b.code === DEFAULT_COUNTRY) - Number(a.code === DEFAULT_COUNTRY) || a.name.localeCompare(b.name));

const COUNTRY_LOOKUP = new Map<string, string>([
  ...COUNTRIES.flatMap((c): [string, string][] => [[c.code.toLowerCase(), c.code], [c.name.toLowerCase(), c.code]]),
  ['usa', 'US'], ['united states of america', 'US'], ['uk', 'GB'],
]);

/** Accepts a 2-letter code or an English country name. */
export function toCountry(v: unknown): string | null {
  return typeof v === 'string' ? COUNTRY_LOOKUP.get(v.trim().toLowerCase()) ?? null : null;
}

export const countryName = (code: string) => names.of(code) ?? code;

const isUsOrCanada = (c: string | undefined) => c === 'US' || c === 'CA';

/** Countries can share a calling code (UK and Jersey), but +1 covers many unrelated ones, so only US and Canada mix there. */
function belongsTo(n: PhoneNumber, country: string): boolean {
  if (n.country === country || (isUsOrCanada(n.country) && isUsOrCanada(country))) return true;
  return n.countryCallingCode !== '1' && n.countryCallingCode === getCountryCallingCode(country as CountryCode);
}

/** Order: a leading "+" country code, then the selected country, then the US. Never guesses beyond that. */
export function normalizePhone(raw: string | null | undefined, country?: string | null, ext?: string | null): PhoneFields {
  if (!raw?.trim()) return { phone: null, phone_e164: null, phone_country: null, phone_ext: null };
  const selected = toCountry(country);
  const international = parsePhoneNumberFromString(raw); // undefined unless the number has a "+"
  const region = selected ?? DEFAULT_COUNTRY;
  const n = international ?? parsePhoneNumberFromString(raw, region as CountryCode);
  const givenExt = ext?.replace(/\D/g, '').slice(0, 15) || null;
  if (!n?.isValid() || (!international && !belongsTo(n, region))) {
    return { phone: raw, phone_e164: null, phone_country: selected, phone_ext: givenExt };
  }
  return { phone: raw, phone_e164: n.number, phone_country: n.country ?? null, phone_ext: n.ext || givenExt };
}

/** The saved E.164 value, or a fresh reading of the original for records that have not been converted. */
function resolve(r: PhoneRecord): PhoneFields {
  if (r.phone_e164) return { phone: r.phone ?? null, phone_e164: r.phone_e164, phone_country: r.phone_country ?? null, phone_ext: r.phone_ext ?? null };
  return normalizePhone(r.phone, r.phone_country, r.phone_ext);
}

const withExt = (text: string, ext: string | null) => (ext ? `${text} ext. ${ext}` : text);

/** How a number appears everywhere. `href` is null and `flagged` is true when it could not be confirmed. */
export function phoneView(r: PhoneRecord): { text: string; href: string | null; flagged: boolean } | null {
  const p = resolve(r);
  const n = p.phone_e164 ? parsePhoneNumberFromString(p.phone_e164) : undefined;
  if (n) return { text: withExt(isUsOrCanada(n.country) ? n.formatNational() : n.formatInternational(), p.phone_ext), href: `tel:${n.number}`, flagged: false };
  return p.phone ? { text: withExt(p.phone, p.phone_ext), href: null, flagged: true } : null;
}

export const formatPhone = (r: PhoneRecord): string => phoneView(r)?.text ?? '';

export interface PhoneDraft { text: string; country: string }

/** Starting values for a phone input. */
export function phoneDraft(r: PhoneRecord = {}): PhoneDraft {
  const p = resolve(r);
  const n = p.phone_e164 ? parsePhoneNumberFromString(p.phone_e164) : undefined;
  if (!n) return { text: p.phone ?? '', country: p.phone_country ?? DEFAULT_COUNTRY };
  return { text: withExt(n.country ? n.formatNational() : n.formatInternational(), p.phone_ext), country: n.country ?? DEFAULT_COUNTRY };
}

/** Format while typing. Text with letters (an extension) is left alone. */
export function typePhone(prev: PhoneDraft, text: string): PhoneDraft {
  if (/[a-z#]/i.test(text)) return { ...prev, text };
  const typer = new AsYouType(prev.country as CountryCode);
  const formatted = typer.input(text);
  return {
    // Reformatting after a deletion would put back the character that was just removed.
    text: text.length > prev.text.length ? formatted : text,
    country: text.trim().startsWith('+') ? typer.getCountry() ?? prev.country : prev.country,
  };
}

/** Columns to save from a phone input. An untouched input changes nothing, so a flagged number never blocks other edits. */
export function phoneFromDraft(draft: PhoneDraft, record: PhoneRecord = {}): { fields: Partial<PhoneFields>; error?: string } {
  const before = phoneDraft(record);
  const sameText = draft.text === before.text;
  if (sameText && (draft.country === before.country || !draft.text)) return { fields: {} };
  // Choosing the country of a flagged number keeps the number exactly as it first arrived.
  const keepOriginal = sameText && phoneView(record)?.flagged;
  const fields = keepOriginal ? normalizePhone(record.phone, draft.country, record.phone_ext) : normalizePhone(draft.text.trim(), draft.country);
  if (!fields.phone || fields.phone_e164) return { fields };
  return {
    fields,
    error: fields.phone.trim().startsWith('+')
      ? 'This is not a valid international number. Check the country code and digits.'
      : `Not a valid phone number for the selected country (${countryName(draft.country)}).`,
  };
}

/** Digits to look for in `phone_search` when a search term is a phone number, however it is punctuated. */
export function phoneSearchDigits(term: string): string | null {
  const m = /^([\d\s()+./-]+)(?:(?:ext|x).*)?$/i.exec(term.trim());
  const digits = m?.[1].replace(/\D/g, '').replace(/^0+/, '') ?? '';
  return digits.length >= 3 ? digits : null;
}
