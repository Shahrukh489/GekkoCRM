import { expect, it, vi } from 'vitest';
import { autoReply } from './sync-google-sheets.mjs';

const lead = { status: 'created', lead_id: 'L1', name: 'Jordan Lee' };
const payload = { email: 'jordan@example.com', message: null };
const setup = (sheets) => {
  const send = vi.fn(async () => {});
  const crm = { logReply: vi.fn(async () => {}) };
  return { send, crm, reply: autoReply({ sheets, apiKey: 'k', crm, send }) };
};

it('is off unless a sheet is named', async () => {
  for (const sheets of [undefined, '', 'website']) {
    const { send, reply } = setup(sheets);
    await reply('facebook', lead, payload);
    expect(send).not.toHaveBeenCalled();
  }
});

it('replies once to a new lead and notes it on the lead', async () => {
  const { send, crm, reply } = setup('facebook, website');
  await reply('facebook', lead, payload);
  expect(send).toHaveBeenCalledExactlyOnceWith('jordan@example.com', { name: 'Jordan Lee', message: null }, { apiKey: 'k', key: 'L1' });
  expect(crm.logReply).toHaveBeenCalledExactlyOnceWith('L1');
});

it('skips repeat leads and leads without an email', async () => {
  const { send, reply } = setup('facebook');
  await reply('facebook', { ...lead, status: 'updated' }, payload);
  await reply('facebook', { ...lead, status: 'replayed' }, payload);
  await reply('facebook', lead, { ...payload, email: null });
  expect(send).not.toHaveBeenCalled();
});

it('does not note a reply that failed to send', async () => {
  const crm = { logReply: vi.fn() };
  const reply = autoReply({ sheets: 'facebook', apiKey: 'k', crm, send: async () => { throw new Error('Resend 500'); } });
  await expect(reply('facebook', lead, payload)).rejects.toThrow('Resend 500');
  expect(crm.logReply).not.toHaveBeenCalled();
});

it('stops on a misspelled sheet or a missing key', () => {
  expect(() => autoReply({ sheets: 'facebok', apiKey: 'k' })).toThrow('facebok');
  expect(() => autoReply({ sheets: 'facebook' })).toThrow('RESEND_API_KEY');
});
