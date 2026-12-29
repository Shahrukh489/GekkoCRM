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

export const isDay = (v: string | null): v is string => /^\d{4}-\d{2}-\d{2}$/.test(v ?? '') && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && utcDay(new Date(`${v}T00:00:00Z`)) === v;

export const today = (timeZone: string, now = new Date()) => isoToLocalInput(now.toISOString(), timeZone).slice(0, 10);

/** The six weeks shown for a month, starting on Sunday. */
export function monthGrid(month: string): string[] {
  const first = new Date(`${month}-01T00:00:00Z`);
  return Array.from({ length: 42 }, (_, i) => utcDay(new Date(first.getTime() + (i - first.getUTCDay()) * 864e5)));
}

export const VIEWS = [
  { value: 'day', label: 'Day' },
  { value: 'work_week', label: 'Work week' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
] as const;
export type View = (typeof VIEWS)[number]['value'];

export const addDays = (day: string, by: number) => utcDay(new Date(Date.parse(`${day}T00:00:00Z`) + by * 864e5));

/** The days a view shows. Weeks start on Sunday; a work week is Monday to Friday. */
export function viewDays(view: View, day: string): string[] {
  if (view === 'day') return [day];
  if (view === 'month') return monthGrid(day.slice(0, 7));
  const sunday = addDays(day, -new Date(`${day}T00:00:00Z`).getUTCDay());
  const week = Array.from({ length: 7 }, (_, i) => addDays(sunday, i));
  return view === 'week' ? week : week.slice(1, 6);
}

/** Previous or next day, week or month. */
export function shiftView(view: View, day: string, by: number): string {
  return view === 'month' ? `${shiftMonth(day.slice(0, 7), by)}-01` : addDays(day, by * (view === 'day' ? 1 : 7));
}

export function viewLabel(view: View, day: string): string {
  if (view === 'day') return dayLabel(day);
  if (view === 'month') return monthLabel(day.slice(0, 7));
  const days = viewDays(view, day);
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
    .formatRange(new Date(`${days[0]}T00:00:00Z`), new Date(`${days[days.length - 1]}T00:00:00Z`)).replace(/\u2009/g, ' ');
}

/** Instants that cover these days in any time zone (a day of slack on each side). */
export function queryRange(days: string[]): { from: string; to: string } {
  return { from: `${addDays(days[0], -1)}T00:00:00.000Z`, to: `${addDays(days[days.length - 1], 2)}T00:00:00.000Z` };
}

/**
 * A wall time in a zone as a UTC instant. Null when the time is skipped as clocks go forward;
 * the first of the two when it happens twice as clocks go back, or the second if only that one is later than `after`.
 */
export function wallTimeToIso(wall: string, timeZone: string, after?: string | null): string | null {
  const asUtc = Date.parse(`${wall}Z`);
  if (Number.isNaN(asUtc)) return null;
  const candidates = [-864e5, 864e5].map((near) => asUtc - tzOffsetMs(new Date(asUtc + near), timeZone)).sort((a, b) => a - b);
  const matches = candidates.filter((t) => isoToLocalInput(new Date(t).toISOString(), timeZone) === wall.slice(0, 16));
  const match = (after ? matches.find((t) => t > Date.parse(after)) : undefined) ?? matches[0];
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

/** Where to draw an appointment: wall times written as if they were UTC. Never empty, even in the hour that repeats. */
export function gridTimes(a: Timed, timeZone: string): { start: string; end: string } {
  const start = `${isoToLocalInput(a.starts_at, timeZone)}:00.000Z`;
  const end = `${isoToLocalInput(a.ends_at, timeZone)}:00.000Z`;
  return { start, end: end > start ? end : new Date(Date.parse(start) + Date.parse(a.ends_at) - Date.parse(a.starts_at)).toISOString() };
}

/** New times after dragging. Moving keeps the real length; resizing keeps the start. Null if the time does not exist or ends too early. */
export function draggedTimes(a: Timed, kind: 'move' | 'resize', wall: string, timeZone: string): Timed | null {
  if (kind === 'resize') {
    const ends_at = wallTimeToIso(wall, timeZone, a.starts_at);
    return ends_at && Date.parse(ends_at) > Date.parse(a.starts_at) ? { starts_at: a.starts_at, ends_at } : null;
  }
  const starts_at = wallTimeToIso(wall, timeZone);
  if (!starts_at) return null;
  return { starts_at, ends_at: new Date(Date.parse(starts_at) + Date.parse(a.ends_at) - Date.parse(a.starts_at)).toISOString() };
}

/** "30 min", "1 hr", "1 hr 15 min" */
export function durationLabel(ms: number): string {
  const min = Math.round(ms / 6e4);
  return [min >= 60 && `${Math.floor(min / 60)} hr`, min % 60 && `${min % 60} min`].filter(Boolean).join(' ') || '0 min';
}

/** The first web address in a location, or null. Only http(s), so it is safe to use as a link. */
export function meetingLink(location: string | null): string | null {
  const text = location?.trim() ?? '';
  return /https?:\/\/\S+/i.exec(text)?.[0] ?? (/^[a-z0-9-]+(\.[a-z0-9-]+)+\/\S+$/i.test(text) ? `https://${text}` : null);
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
