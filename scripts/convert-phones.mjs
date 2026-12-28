// Converts existing phone numbers to E.164. The original number is never changed.
// Preview (default, changes nothing): npm run phones:convert
// Convert, after backing up:          npm run phones:convert -- --apply --backup=<path to the backup file>
// Settings: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, from the environment or .env.sheets.local
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { formatPhone, normalizePhone } from '../supabase/functions/_shared/phone.ts';

const TABLES = ['leads', 'customers', 'companies', 'contacts'];
const PAGE = 500;

async function main() {
  const envFile = fileURLToPath(new URL('../.env.sheets.local', import.meta.url));
  const env = { ...(existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {}), ...process.env };
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = env;
  if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');

  const apply = process.argv.includes('--apply');
  const backup = process.argv.find((a) => a.startsWith('--backup='))?.slice('--backup='.length);
  if (apply && !(backup && existsSync(backup) && statSync(backup).size > 0)) {
    throw new Error('Back up the database first, then pass the file with --backup=<path>');
  }

  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  const call = async (path, init = {}) => {
    const res = await fetch(`${url}/rest/v1/${path}`, { ...init, headers: { ...headers, ...init.headers }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`${path.split('?')[0]}: ${res.status} ${(await res.json().catch(() => null))?.message ?? ''}`);
    return res.json();
  };

  console.log(`${apply ? 'CONVERTING' : 'PREVIEW, nothing will be changed'}: ${url}\n`);
  for (const table of TABLES) {
    const rows = [];
    for (let from = 0, page; !page || page.length === PAGE; from += PAGE) {
      page = await call(`${table}?select=id,phone,phone_country,phone_ext&phone=not.is.null&phone_e164=is.null&order=id&limit=${PAGE}&offset=${from}`);
      rows.push(...page);
    }
    const parsed = rows.map((r) => ({ ...r, next: normalizePhone(r.phone, r.phone_country, r.phone_ext) }));
    const valid = parsed.filter((r) => r.next.phone_e164);
    const flagged = parsed.filter((r) => !r.next.phone_e164);
    const countries = Object.entries(Object.groupBy(valid, (r) => r.next.phone_country ?? 'none')).map(([c, l]) => `${c} ${l.length}`);
    console.log(`${table}: ${rows.length} to check, ${valid.length} would convert${countries.length ? ` (${countries.join(', ')})` : ''}, ${flagged.length} flagged`);
    [...new Map(valid.map((r) => [r.phone.replace(/\d/g, '9') + r.next.phone_country, r])).values()]
      .forEach((r) => console.log(`  e.g. ${r.phone}  ->  ${r.next.phone_e164}  shown as ${formatPhone(r.next)}`));
    flagged.forEach((r) => console.log(`  CHECK ${r.phone}  (${table} ${r.id})`));

    if (!apply) continue;
    let done = 0;
    for (const { id, phone, next } of valid) {
      const { phone: _, ...fields } = next;
      // Only if the number is still the one that was read.
      const saved = await call(`${table}?id=eq.${id}&phone=eq.${encodeURIComponent(phone)}&phone_e164=is.null&select=id`,
        { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(fields) });
      done += saved.length;
    }
    if (rows.length) console.log(`  converted ${done} of ${valid.length}`);
  }
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
