// Runs the Google Sheets lead sync from this computer. Online, the sheet-sync Edge Function does it every 5 minutes.
// Usage: npm run sync:sheets [-- --dry-run]      Settings: .env.sheets.local (see scripts/sheets.env.example)
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { runSync } from '../supabase/functions/_shared/sheet-sync.mjs';

const fromRoot = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const readEnv = (p) => (existsSync(fromRoot(p)) ? parseEnv(readFileSync(fromRoot(p), 'utf8')) : {});

try {
  const env = { ...readEnv('supabase/functions/.env'), ...readEnv('.env.sheets.local'), ...process.env };
  if (!env.GOOGLE_SERVICE_ACCOUNT_FILE) throw new Error('Missing in .env.sheets.local: GOOGLE_SERVICE_ACCOUNT_FILE');
  console.log(new Date().toISOString());
  const ok = await runSync({ env, googleKey: JSON.parse(readFileSync(env.GOOGLE_SERVICE_ACCOUNT_FILE, 'utf8')), dryRun: process.argv.includes('--dry-run') });
  if (!ok) process.exitCode = 1;
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
