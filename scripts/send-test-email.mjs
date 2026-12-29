// Sends one test email using the Resend details in supabase/functions/.env. Usage: npm run test:email
// Add -- --reply=you@example.com to get a sample of the automatic reply to new leads instead.
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { sendAdminEmail } from '../supabase/functions/_shared/lead-email.ts';
import { sendWelcomeEmail } from '../supabase/functions/_shared/lead-welcome-email.ts';

const env = parseEnv(readFileSync(new URL('../supabase/functions/.env', import.meta.url), 'utf8'));
const replyTo = process.argv.find((a) => a.startsWith('--reply='))?.slice('--reply='.length);
const missing = ['RESEND_API_KEY', 'RESEND_FROM_EMAIL', 'ADMIN_NOTIFICATION_EMAIL'].filter((k) => !env[k]);
if (missing.length) {
  console.error(`Fill in supabase/functions/.env first: ${missing.join(', ')}`);
  process.exitCode = 1;
} else {
  try {
    const inTwoDays = `${new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10)}T14:00:00-0600`;
    if (replyTo) await sendWelcomeEmail(replyTo, { name: 'Jordan Lee', message: `Good time to talk: ${inTwoDays}` }, { apiKey: env.RESEND_API_KEY, key: `test-${Date.now()}` });
    else await sendAdminEmail(
      { subject: 'Test: CRM lead emails are working', html: '<p>New leads in your CRM will be emailed to this address.</p>' },
      { apiKey: env.RESEND_API_KEY, from: env.RESEND_FROM_EMAIL, to: env.ADMIN_NOTIFICATION_EMAIL },
    );
    console.log('Resend accepted the test email. Check your inbox and spam folder.');
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
