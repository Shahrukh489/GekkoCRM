import { describe, expect, it } from 'vitest';
import { buildWelcomeEmail, firstName, requestedCallTime } from './lead-welcome-email';

const now = new Date('2026-12-29T22:00:00Z');
const ask = (t: string) => requestedCallTime(`Good time to talk: ${t}`, now);

it('uses a tidy first name, or none when it does not look like one', () => {
  expect(['JORDAN lee', 'maría', "O'Brien x", 'McKay'].map(firstName)).toEqual(['Jordan', 'María', "O'Brien", 'McKay']);
  expect(['', null, 'J', 'win-$500', 'http://x.co', 'www.spam.com', '<b>Al</b>'].map(firstName)).toEqual(Array(7).fill(null));
});

describe('requestedCallTime', () => {
  it("shows the lead's own clock when their offset is known", () => {
    expect(ask('2026-12-29T19:05:37-0500')).toBe('Tuesday, December 29 at 7:05 PM (your time)');
  });
  it('shows Central Time when it is not', () => {
    expect(ask('2026-12-30T20:00:00+0000')).toBe('Wednesday, December 30 at 2:00 PM Central Time');
  });
  it('ignores past, unreadable and missing times', () => {
    expect([ask('2026-12-29T13:00:00-0500'), ask('whenever'), requestedCallTime(null, now)]).toEqual([null, null, null]);
  });
});

describe('buildWelcomeEmail', () => {
  it('asks to confirm the requested time', () => {
    const m = buildWelcomeEmail({ name: 'Jordan Lee', message: 'Good time to talk: 2027-01-05T14:00:00-0600' }, { now });
    expect(m.subject).toBe("Jordan, let's schedule your call");
    expect(m.html).toContain('Tuesday, January 5 at 2:00 PM (your time)');
    expect(m.html).toContain('Confirm this time');
    expect(m.html).toContain('mailto:sales@gekko-ai.com?subject=Confirming%20my%20call');
    expect(m.text).toContain('Reply "yes" to confirm');
  });
  it('asks for a time when there is none', () => {
    const m = buildWelcomeEmail({ name: null, message: 'We sell tacos' }, { now });
    expect(m.subject).toBe("Let's schedule your call");
    expect(m.html).toContain('Send us a time');
    expect(m.html).not.toContain('Confirm this time');
  });
  it('never repeats what someone typed into the form', () => {
    const m = buildWelcomeEmail({ name: '<script>', message: 'Buy now http://spam.example\nGood time to talk: <b>now</b>' }, { now });
    expect(m.html + m.text + m.subject).not.toMatch(/spam|<script|<b>/);
  });
});
