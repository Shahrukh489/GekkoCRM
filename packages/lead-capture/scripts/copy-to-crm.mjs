// Serve the built script from the CRM origin: https://crm.example.com/gecko-leads.js
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const target = resolve(here, '../../../apps/crm/public');
mkdirSync(target, { recursive: true });
copyFileSync(resolve(here, '../dist/gecko-leads.js'), resolve(target, 'gecko-leads.js'));
console.log('Copied gecko-leads.js to apps/crm/public');
