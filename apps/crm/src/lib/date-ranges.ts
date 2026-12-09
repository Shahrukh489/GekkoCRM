import { tzOffsetMs } from './format';

export type RangePreset = 'today' | '7d' | '30d' | 'this_month' | 'last_month' | 'this_year' | 'custom';

export const RANGE_LABELS: Record<RangePreset, string> = {
  today: 'Today',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  this_month: 'This month',
  last_month: 'Last month',
  this_year: 'This year',
  custom: 'Custom',
};

/** Midnight of a calendar date in timeZone, as a UTC Date. */
export function zonedMidnight(y: number, m: number, d: number, timeZone: string): Date {
  const guess = new Date(Date.UTC(y, m - 1, d));
  const offset = tzOffsetMs(guess, timeZone);
  const result = new Date(guess.getTime() - offset);
  // Correct across DST transitions
  const offset2 = tzOffsetMs(result, timeZone);
  return offset2 === offset ? result : new Date(guess.getTime() - offset2);
}

function zonedParts(now: Date, timeZone: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(now).map((x) => [x.type, x.value]),
  );
  return { y: +p.year, m: +p.month, d: +p.day };
}

/** Half-open [from, to) range in UTC for a preset, evaluated in the user's time zone. */
export function resolveRange(
  preset: RangePreset,
  timeZone: string,
  now = new Date(),
  custom?: { from: string; to: string },
): { from: Date; to: Date } {
  const { y, m, d } = zonedParts(now, timeZone);
  const startOfToday = zonedMidnight(y, m, d, timeZone);
  const startOfTomorrow = zonedMidnight(y, m, d + 1, timeZone);
  switch (preset) {
    case 'today':
      return { from: startOfToday, to: startOfTomorrow };
    case '7d':
      return { from: zonedMidnight(y, m, d - 6, timeZone), to: startOfTomorrow };
    case '30d':
      return { from: zonedMidnight(y, m, d - 29, timeZone), to: startOfTomorrow };
    case 'this_month':
      return { from: zonedMidnight(y, m, 1, timeZone), to: startOfTomorrow };
    case 'last_month':
      return { from: zonedMidnight(y, m - 1, 1, timeZone), to: zonedMidnight(y, m, 1, timeZone) };
    case 'this_year':
      return { from: zonedMidnight(y, 1, 1, timeZone), to: startOfTomorrow };
    case 'custom': {
      if (!custom?.from || !custom?.to) return { from: zonedMidnight(y, m, d - 29, timeZone), to: startOfTomorrow };
      const [fy, fm, fd] = custom.from.split('-').map(Number);
      const [ty, tm, td] = custom.to.split('-').map(Number);
      return { from: zonedMidnight(fy, fm, fd, timeZone), to: zonedMidnight(ty, tm, td + 1, timeZone) };
    }
  }
}
