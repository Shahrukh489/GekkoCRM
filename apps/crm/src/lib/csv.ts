import Papa from 'papaparse';
import { normalizePhone } from './phone';

/** Phone columns for an imported row: parsed when possible, otherwise kept as entered and flagged. */
export function importedPhone(v: ParsedLeadRow['values']) {
  return normalizePhone(v.phone as string | undefined, v.phone_country as string | undefined, v.phone_ext as string | undefined);
}

/** Prevent CSV/formula injection when a file is opened in a spreadsheet. */
export function sanitizeCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = Array.isArray(v) ? v.join('; ') : typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

export function toCsv<T extends Record<string, unknown>>(rows: T[], columns: { key: keyof T; header: string }[]): string {
  return Papa.unparse({
    fields: columns.map((c) => c.header),
    data: rows.map((r) => columns.map((c) => sanitizeCell(r[c.key]))),
  });
}

export function downloadCsv(filename: string, csv: string) {
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}

export const LEAD_IMPORT_FIELDS = [
  'first_name', 'last_name', 'email', 'phone', 'phone_country', 'phone_ext', 'business_name', 'website', 'industry',
  'requested_service', 'budget_range', 'message', 'source', 'tags',
] as const;
export type LeadImportField = (typeof LEAD_IMPORT_FIELDS)[number];

const HEADER_ALIASES: Record<string, LeadImportField> = {
  'first name': 'first_name', firstname: 'first_name', first: 'first_name',
  'last name': 'last_name', lastname: 'last_name', last: 'last_name', surname: 'last_name',
  'e-mail': 'email', 'email address': 'email', mail: 'email',
  'phone number': 'phone', mobile: 'phone', tel: 'phone', telephone: 'phone',
  country: 'phone_country', extension: 'phone_ext', ext: 'phone_ext', 'phone extension': 'phone_ext',
  company: 'business_name', business: 'business_name', 'business name': 'business_name', 'company name': 'business_name',
  url: 'website', site: 'website', 'business website': 'website',
  service: 'requested_service', 'requested service': 'requested_service', interest: 'requested_service',
  budget: 'budget_range', notes: 'message', comments: 'message', 'lead source': 'source',
};

export function mapHeader(h: string): LeadImportField | null {
  const k = h.trim().toLowerCase().replace(/_/g, ' ');
  if ((LEAD_IMPORT_FIELDS as readonly string[]).includes(k.replace(/ /g, '_'))) return k.replace(/ /g, '_') as LeadImportField;
  return HEADER_ALIASES[k] ?? null;
}

export interface ParsedLeadRow {
  row: number;
  values: Partial<Record<LeadImportField, string | string[]>>;
  error?: string;
}

export function parseLeadCsv(text: string): { rows: ParsedLeadRow[]; unmapped: string[] } {
  const res = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ''), { header: true, skipEmptyLines: 'greedy' });
  const headers = res.meta.fields ?? [];
  const unmapped = headers.filter((h) => !mapHeader(h));
  const rows = res.data.map((raw, i) => {
    const values: ParsedLeadRow['values'] = {};
    for (const h of headers) {
      const f = mapHeader(h);
      const v = (raw[h] ?? '').trim();
      if (!f || !v) continue;
      values[f] = f === 'tags' ? v.split(/[;,]/).map((t) => t.trim()).filter(Boolean) : v;
    }
    let error: string | undefined;
    const email = values.email as string | undefined;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) error = 'Invalid email';
    else if (!email && !values.phone && !values.first_name && !values.business_name) error = 'Needs a name, email, phone or business';
    if (email) values.email = email.toLowerCase();
    return { row: i + 2, values, error };
  });
  return { rows, unmapped };
}
