import { expect, it, vi } from 'vitest';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import { autoReply, googleAssertion } from './sheet-sync.mjs';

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

it('signs a read-only request that Google can verify', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  const [head, claims, signature] = (await googleAssertion({ client_email: 'reader@example.com', private_key: privateKey }, 1000)).split('.');
  expect(createVerify('RSA-SHA256').update(`${head}.${claims}`).verify(publicKey, signature, 'base64url')).toBe(true);
  expect(JSON.parse(Buffer.from(claims, 'base64url'))).toMatchObject({ iss: 'reader@example.com', scope: 'https://www.googleapis.com/auth/spreadsheets.readonly', iat: 1000, exp: 4600 });
});
