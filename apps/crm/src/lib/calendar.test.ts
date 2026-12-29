import { describe, expect, it } from 'vitest';
import {
  appointmentDays, cleanTitle, customerTime, draggedTimes, durationLabel, gridTimes, groupByDay, isDay, meetingLink, monthGrid, monthLabel, overlaps, queryRange,
  rangeLabel, requestedTime, shiftMonth, shiftView, titleOrDefault, viewDays, viewLabel, wallTimeToIso,
} from './calendar';

const CT = 'America/Chicago';
const appt = (start: string, end: string) => ({ starts_at: start, ends_at: end });

describe('month navigation', () => {
  it('crosses the year in both directions', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(monthLabel('2027-01')).toBe('January 2027');
  });
  it('shows six full weeks starting on Sunday', () => {
    const jan = monthGrid('2027-01');
    expect(jan).toHaveLength(42);
    expect([jan[0], jan[5], jan[41]]).toEqual(['2026-12-27', '2027-01-01', '2027-02-06']);
    expect(monthGrid('2026-02')[0]).toBe('2026-02-01'); // the 1st is a Sunday
  });
  it('loads enough to fill the grid in any zone', () => {
    const { from, to } = queryRange(monthGrid('2027-01'));
    for (const tz of ['Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
      expect(from <= wallTimeToIso('2026-12-27T00:00', tz)!).toBe(true);
      expect(to >= wallTimeToIso('2027-02-07T00:00', tz)!).toBe(true);
    }
  });
});

describe('placing appointments', () => {
  it('sorts a busy day by start time', () => {
    const day = Array.from({ length: 12 }, (_, i) => appt(`2027-01-05T${String(23 - i).padStart(2, '0')}:00:00Z`, `2027-01-05T${String(23 - i).padStart(2, '0')}:30:00Z`));
    const list = groupByDay(day, CT).get('2027-01-05')!;
    expect(list).toHaveLength(12);
    expect(list.map((a) => a.starts_at)).toEqual([...day.map((a) => a.starts_at)].sort());
  });
  it('uses the local day, not the UTC day', () => {
    expect(appointmentDays(appt('2027-01-01T03:00:00Z', '2027-01-01T04:00:00Z'), CT)).toEqual(['2026-12-31']);
  });
  it('shows an appointment that crosses midnight on both days, but not one that ends at midnight', () => {
    const late = appt('2027-01-01T05:00:00Z', '2027-01-01T07:00:00Z'); // 11 PM – 1 AM
    expect(appointmentDays(late, CT)).toEqual(['2026-12-31', '2027-01-01']);
    expect(rangeLabel(late, CT)).toBe('Thu, Dec 31, 2026, 11:00 PM – Fri, Jan 1, 2027, 1:00 AM');
    expect(appointmentDays(appt('2027-01-01T05:00:00Z', '2027-01-01T06:00:00Z'), CT)).toEqual(['2026-12-31']);
  });
  it('detects overlaps, but not back-to-back appointments', () => {
    const a = appt('2027-01-05T15:00:00Z', '2027-01-05T16:00:00Z');
    expect(overlaps(a, appt('2027-01-05T15:30:00Z', '2027-01-05T15:45:00Z'))).toBe(true);
    expect(overlaps(a, appt('2027-01-05T14:00:00Z', '2027-01-05T17:00:00+00:00'))).toBe(true);
    expect(overlaps(a, appt('2027-01-05T16:00:00Z', '2027-01-05T17:00:00Z'))).toBe(false);
  });
});

describe('time zones and daylight saving', () => {
  it('converts Central time on both sides of the change', () => {
    expect(wallTimeToIso('2027-01-05T14:00', CT)).toBe('2027-01-05T20:00:00.000Z');
    expect(wallTimeToIso('2027-07-05T14:00', CT)).toBe('2027-07-05T19:00:00.000Z');
    // March 14, 2027: 2 AM becomes 3 AM
    expect(wallTimeToIso('2027-03-14T01:30', CT)).toBe('2027-03-14T07:30:00.000Z');
    expect(wallTimeToIso('2027-03-14T02:30', CT)).toBeNull();
    expect(wallTimeToIso('2027-03-14T03:30', CT)).toBe('2027-03-14T08:30:00.000Z');
    // November 7, 2027: 1 AM happens twice
    expect(wallTimeToIso('2027-11-07T01:30', CT)).toBe('2027-11-07T06:30:00.000Z');
    expect(wallTimeToIso('2027-11-07T02:30', CT)).toBe('2027-11-07T08:30:00.000Z');
  });
  it('uses the second 1:15 AM when only that one is after the start', () => {
    const start = wallTimeToIso('2027-11-07T01:45', CT)!; // 1:45 AM CDT
    expect(wallTimeToIso('2027-11-07T01:15', CT, start)).toBe('2027-11-07T07:15:00.000Z'); // 1:15 AM CST, 30 minutes later
  });
  it('keeps the real length when dragging across the change', () => {
    const a = appt('2027-03-13T07:30:00Z', '2027-03-13T08:30:00Z'); // 1:30 – 2:30 AM
    expect(draggedTimes(a, 'move', '2027-03-14T01:30', CT)).toEqual({ starts_at: '2027-03-14T07:30:00.000Z', ends_at: '2027-03-14T08:30:00.000Z' });
    expect(draggedTimes(a, 'move', '2027-03-14T02:30', CT)).toBeNull();
  });
  it('gives the customer time only when it differs', () => {
    const a = appt('2027-01-05T20:00:00Z', '2027-01-05T20:30:00Z');
    expect(rangeLabel(a, CT)).toBe('Tue, Jan 5, 2027, 2:00 PM – 2:30 PM');
    expect(customerTime({ ...a, customer_timezone: 'America/New_York' }, CT)).toBe('Tue, Jan 5, 2027, 3:00 PM – 3:30 PM');
    expect(customerTime({ ...a, customer_timezone: 'Asia/Karachi' }, CT)).toBe('Wed, Jan 6, 2027, 1:00 AM – 1:30 AM');
    expect(customerTime({ ...a, customer_timezone: 'America/Menominee' }, CT)).toBeNull();
    expect(customerTime({ ...a, customer_timezone: 'Not/AZone' }, CT)).toBeNull();
  });
});

describe('requested times', () => {
  it('reads both formats Facebook sends', () => {
    expect(requestedTime('Good time to talk: 2026-12-29T10:00:00-0500')).toEqual({ iso: '2026-12-29T15:00:00.000Z', offset: 'UTC-5' });
    expect(requestedTime('Good time to talk: 2026-12-29T01:00:00+0000')).toEqual({ iso: '2026-12-29T01:00:00.000Z', offset: null });
    expect(requestedTime('Good time to talk: Jun 9, 2026 at 10:15 AM EDT')?.iso).toBe('2026-06-09T14:15:00.000Z');
    expect(requestedTime('Good time to talk: whenever')).toBeNull();
    expect(requestedTime(null)).toBeNull();
  });
});

describe('titles', () => {
  it('uses the default until someone types a title', () => {
    expect(titleOrDefault(null, 'website_demo', 'Jane Smith')).toBe('Website Demo - Jane Smith');
    expect(titleOrDefault('Pricing call', 'website_demo', 'Jane Smith')).toBe('Pricing call');
  });
  it('trims, limits and clears', () => {
    expect(cleanTitle('  Pricing   call ')).toBe('Pricing call');
    expect(cleanTitle('   ')).toBeNull();
    expect(cleanTitle('x'.repeat(150))).toHaveLength(100);
  });
});

describe('views', () => {
  it('shows the right days', () => {
    expect(viewDays('day', '2027-01-12')).toEqual(['2027-01-12']);
    expect(viewDays('week', '2027-01-12')).toEqual(['2027-01-10', '2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15', '2027-01-16']);
    expect(viewDays('work_week', '2026-12-31')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']);
    expect(viewDays('month', '2027-01-12')).toHaveLength(42);
  });
  it('moves by the selected view', () => {
    expect(shiftView('day', '2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftView('work_week', '2026-12-31', 1)).toBe('2027-01-07');
    expect(shiftView('week', '2027-01-03', -1)).toBe('2026-12-27');
    expect(shiftView('month', '2027-01-31', 1)).toBe('2027-02-01');
  });
  it('names the period', () => {
    expect(viewLabel('day', '2027-01-12')).toBe('Tuesday, January 12, 2027');
    expect(viewLabel('work_week', '2026-12-31')).toBe('Dec 28, 2026 – Jan 1, 2027');
    expect(viewLabel('month', '2027-01-12')).toBe('January 2027');
  });
  it('checks dates from the address bar', () => {
    expect(isDay('2027-01-12')).toBe(true);
    expect([isDay('2027-02-30'), isDay('2027-1-1'), isDay(null)]).toEqual([false, false, false]);
  });
});

describe('time grid', () => {
  it('places a block at its local start and end, across midnight too', () => {
    expect(gridTimes(appt('2027-01-01T05:00:00Z', '2027-01-01T07:00:00Z'), CT)).toEqual({ start: '2026-12-31T23:00:00.000Z', end: '2027-01-01T01:00:00.000Z' });
  });
  it('still draws a block in the hour that repeats', () => {
    expect(gridTimes(appt('2027-11-07T06:45:00Z', '2027-11-07T07:15:00Z'), CT)).toEqual({ start: '2027-11-07T01:45:00.000Z', end: '2027-11-07T02:15:00.000Z' });
  });
  it('moves and resizes', () => {
    const a = appt('2027-01-05T20:00:00Z', '2027-01-05T20:45:00Z');
    expect(draggedTimes(a, 'move', '2027-01-06T09:00', CT)).toEqual({ starts_at: '2027-01-06T15:00:00.000Z', ends_at: '2027-01-06T15:45:00.000Z' });
    expect(draggedTimes(a, 'resize', '2027-01-05T15:30', CT)).toEqual({ starts_at: a.starts_at, ends_at: '2027-01-05T21:30:00.000Z' });
    expect(draggedTimes(a, 'resize', '2027-01-05T13:00', CT)).toBeNull();
  });
  it('describes a length', () => {
    expect([30, 60, 75, 0].map((m) => durationLabel(m * 6e4))).toEqual(['30 min', '1 hr', '1 hr 15 min', '0 min']);
  });
  it('finds a meeting link, and nothing unsafe', () => {
    expect(meetingLink('Zoom: https://zoom.us/j/123')).toBe('https://zoom.us/j/123');
    expect(meetingLink('meet.google.com/abc-def')).toBe('https://meet.google.com/abc-def');
    expect([meetingLink('123 Main St.'), meetingLink('(832) 757-2651'), meetingLink('javascript:alert(1)'), meetingLink(null)]).toEqual([null, null, null, null]);
  });
});
