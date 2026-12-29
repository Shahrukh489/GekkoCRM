/** Shown first wherever a time zone is chosen. */
const COMMON: Record<string, string> = {
  'America/Chicago': 'Central Time',
  'America/New_York': 'Eastern Time',
  'America/Denver': 'Mountain Time',
  'America/Phoenix': 'Arizona Time',
  'America/Los_Angeles': 'Pacific Time',
  'America/Anchorage': 'Alaska Time',
  'Pacific/Honolulu': 'Hawaii Time',
  UTC: 'UTC',
};
export const COMMON_ZONES = Object.keys(COMMON);

/** "Central Time", or the zone's own name ("Asia/Karachi") outside the common list. */
export function zoneName(zone: string): string {
  return COMMON[zone] ?? zone.replace(/_/g, ' ');
}

/** A short name that is right all year: "CT", not "CST" in winter and "CDT" in summer. */
export function zoneAbbreviation(zone: string): string {
  if (zone === 'UTC') return zone;
  return new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortGeneric' }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value ?? zone;
}

export function zoneLabel(zone: string): string {
  const name = zoneName(zone);
  const short = zoneAbbreviation(zone);
  return name === short ? name : `${name} (${short})`;
}

/** Every zone the browser knows, common ones first. */
export function allZones(current?: string): string[] {
  const known = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? [];
  return [...new Set([...COMMON_ZONES, ...(current ? [current] : []), ...known])];
}
