import { describe, expect, it, vi } from 'vitest';
import { buildImportEmail, buildLeadEmail, sendAdminEmail } from './lead-email';

const cfg = { apiKey: 'test-key', from: 'CRM <crm@example.com>', to: 'owner@example.com' };

describe('buildLeadEmail', () => {
  it('includes the details that exist and links to the lead', () => {
    const m = buildLeadEmail({ kind: 'created', lead_id: 'L1', name: 'Jane Doe', email: 'jane@example.com', phone: null }, 'https://crm.example.com/');
    expect(m.subject).toBe('New lead: Jane Doe');
    expect(m.html).toContain('jane@example.com');
    expect(m.html).not.toContain('Phone');
    const phone = (p: string) => buildLeadEmail({ kind: 'created', lead_id: 'L1', name: 'Jane', phone: p }).html;
    expect(phone('8327572651')).toContain('<a href="tel:+18327572651" style="white-space:nowrap">(832) 757-2651</a>');
    expect(phone('<b>12')).toContain('&lt;b&gt;12 (check number)');
    expect(m.html).toContain('href="https://crm.example.com/leads/L1"');
  });

  it('escapes submitted text and keeps the subject on one line', () => {
    const m = buildLeadEmail({ kind: 'created', lead_id: 'L1', name: 'A\r\nBcc: x', message: '<script>x</script>\nhi' });
    expect(m.subject).toBe('New lead: A Bcc: x');
    expect(m.html).toContain('&lt;script&gt;x&lt;/script&gt;<br/>hi');
  });

  it('labels repeat submissions as returning', () => {
    expect(buildLeadEmail({ kind: 'updated', lead_id: 'L1', name: 'Jane' }).subject).toBe('Returning lead: Jane');
  });
});

it('summarises an import', () => {
  expect(buildImportEmail(1).subject).toBe('1 new lead imported');
  expect(buildImportEmail(250).subject).toBe('250 new leads imported');
});

describe('sendAdminEmail', () => {
  it('sends to the configured address', async () => {
    const f = vi.fn(async () => new Response('{}', { status: 200 }));
    expect(await sendAdminEmail({ subject: 's', html: 'h' }, cfg, f as unknown as typeof fetch)).toBe(true);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(JSON.parse(init.body as string)).toEqual({ from: cfg.from, to: [cfg.to], subject: 's', html: 'h' });
  });

  it('does nothing when not configured', async () => {
    const f = vi.fn();
    expect(await sendAdminEmail({ subject: 's', html: 'h' }, { ...cfg, apiKey: '' }, f as unknown as typeof fetch)).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });

  it('throws when Resend rejects the message', async () => {
    const f = vi.fn(async () => new Response('bad domain', { status: 403 }));
    await expect(sendAdminEmail({ subject: 's', html: 'h' }, cfg, f as unknown as typeof fetch)).rejects.toThrow('Resend 403');
  });
});
