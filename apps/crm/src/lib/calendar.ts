import { APPOINTMENT_TYPES, labelFor } from './constants';
import { isoToLocalInput, tzOffsetMs } from './format';

// Months are "YYYY-MM", days "YYYY-MM-DD" and wall times "YYYY-MM-DDTHH:mm", always in the zone being displayed.
export interface Timed { starts_at: string; ends_at: string }

export const TITLE_MAX = 100;

/** What someone typed as a title, ready to save. Null means "use the default". */
export const cleanTitle = (typed: string): string | null => typed.replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX).trim() || null;

/** The typed title, or "Website Demo - Jane Smith". Keep in step with appointment_title in the database. */
export const titleOrDefault = (title: string | null, type: string, name: string): string => title || `${labelFor(APPOINTMENT_TYPES, type)} - ${name}`;

const pad = (n: number) => String(n).padStart(2, '0');
const utcDay = (d: Date) => d.toISOString().slice(0, 10);

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

export function monthLabel(month: string): string {
  return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`));
}

export function dayLabel(day: string): string {
  return new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
}

export const isMonth = (v: string | null): v is string => /^\d{4}-(0[1-9]|1[0-2])$/.test(v ?? '');

export const today = (timeZone: string, now = new Date()) => isoToLocalInput(now.toISOString(), timeZone).slice(0, 10);

/** The six weeks shown for a month, starting on Sunday. */
export function monthGrid(month: string): string[] {
  const first = new Date(`${month}-01T00:00:00Z`);
  return Array.from({ length: 42 }, (_, i) => utcDay(new Date(first.getTime() + (i - first.getUTCDay()) * 864e5)));
}

/** Instants that cover the grid in any time zone (a day of slack on each side). */
export function monthQueryRange(month: string): { from: string; to: string } {
  const days = monthGrid(month);
  const at = (day: string, by: number) => new Date(Date.parse(`${day}T00:00:00Z`) + by * 864e5).toISOString();
  return { from: at(days[0], -1), to: at(days[41], 2) };
}

/**
 * A wall time in a zone as a UTC instant. Null when the time is skipped as clocks go forward;
 * the first of the two when it happens twice as clocks go back.
 */
export function wallTimeToIso(wall: string, timeZone: string): string | null {
  const asUtc = Date.parse(`${wall}Z`);
  if (Number.isNaN(asUtc)) return null;
  const candidates = [-864e5, 864e5].map((near) => asUtc - tzOffsetMs(new Date(asUtc + near), timeZone)).sort((a, b) => a - b);
  const match = candidates.find((t) => isoToLocalInput(new Date(t).toISOString(), timeZone) === wall.slice(0, 16));
  return match === undefined ? null : new Date(match).toISOString();
}

/** Days an appointment touches. One that ends exactly at midnight does not reach the next day. */
export function appointmentDays(a: Timed, timeZone: string): string[] {
  const last = isoToLocalInput(new Date(Date.parse(a.ends_at) - 1).toISOString(), timeZone).slice(0, 10);
  const days = [isoToLocalInput(a.starts_at, timeZone).slice(0, 10)];
  while (days[days.length - 1] < last) days.push(utcDay(new Date(Date.parse(`${days[days.length - 1]}T00:00:00Z`) + 864e5)));
  return days;
}

/** Appointments by day, each day sorted by start time. */
export function groupByDay<T extends Timed>(items: T[], timeZone: string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const a of [...items].sort((x, y) => Date.parse(x.starts_at) - Date.parse(y.starts_at))) {
    for (const day of appointmentDays(a, timeZone)) map.set(day, [...(map.get(day) ?? []), a]);
  }
  return map;
}

/** Back-to-back appointments do not overlap. */
export function overlaps(a: Timed, b: Timed): boolean {
  return Date.parse(a.starts_at) < Date.parse(b.ends_at) && Date.parse(b.starts_at) < Date.parse(a.ends_at);
}

/** Move the end with the start so the real length stays the same. */
export function keepLength(oldStart: string, oldEnd: string, newStart: string, timeZone: string): string {
  const [a, b, c] = [oldStart, oldEnd, newStart].map((w) => wallTimeToIso(w, timeZone));
  if (!a || !b || !c || b <= a) return oldEnd;
  return isoToLocalInput(new Date(Date.parse(c) + Date.parse(b) - Date.parse(a)).toISOString(), timeZone);
}

export function timeLabel(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
}

/** "Tue, Jan 5, 2027, 2:00 PM – 2:30 PM", with the second date only when it crosses midnight. */
export function rangeLabel(a: Timed, timeZone: string): string {
  const date = (iso: string) => new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(iso));
  const end = date(a.starts_at) === date(a.ends_at) ? '' : `${date(a.ends_at)}, `;
  return `${date(a.starts_at)}, ${timeLabel(a.starts_at, timeZone)} – ${end}${timeLabel(a.ends_at, timeZone)}`;
}

/** The customer's local time, or null when it is unknown or the same as ours. */
export function customerTime(a: Timed & { customer_timezone: string | null }, timeZone: string): string | null {
  if (!a.customer_timezone) return null;
  try {
    const theirs = rangeLabel(a, a.customer_timezone);
    return theirs === rangeLabel(a, timeZone) ? null : theirs;
  } catch {
    return null; // a zone this browser does not know
  }
}

/** The time a lead asked for on a Facebook form ("Good time to talk: …"), with their UTC offset when it was given. */
export function requestedTime(message: string | null): { iso: string; offset: string | null } | null {
  const raw = /^Good time to talk: (.+)$/m.exec(message ?? '')?.[1].trim();
  if (!raw) return null;
  const t = Date.parse(raw.replace(/([+-]\d{2})(\d{2})$/, '$1:$2').replace(' at ', ' ').replace(/\s/g, ' '));
  if (Number.isNaN(t)) return null;
  const [, sign, h, m] = /([+-])(\d{2}):?(\d{2})$/.exec(raw) ?? [];
  // Facebook sends +0000 when it does not pass on the person's zone.
  return { iso: new Date(t).toISOString(), offset: sign && `${h}${m}` !== '0000' ? `UTC${sign}${Number(h)}${m === '00' ? '' : `:${m}`}` : null };
}
