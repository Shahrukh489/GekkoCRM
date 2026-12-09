// First/last touch marketing attribution, stored first-party in localStorage.

export const PARAM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'gbraid', 'wbraid', 'fbclid'] as const;
export type Touch = Partial<Record<(typeof PARAM_KEYS)[number] | 'landing_page' | 'referrer' | 'timestamp', string>>;

const FIRST_KEY = 'gecko_first_touch';
const LAST_KEY = 'gecko_last_touch';
const TTL_MS = 90 * 24 * 60 * 60 * 1000;

interface Stored { touch: Touch; expires: number }

function read(storage: Storage | null, key: string): Touch | undefined {
  try {
    const raw = storage?.getItem(key);
    if (!raw) return undefined;
    const v = JSON.parse(raw) as Stored;
    if (!v || typeof v.expires !== 'number' || v.expires < Date.now()) {
      storage?.removeItem(key);
      return undefined;
    }
    return v.touch;
  } catch {
    return undefined;
  }
}

function write(storage: Storage | null, key: string, touch: Touch) {
  try {
    storage?.setItem(key, JSON.stringify({ touch, expires: Date.now() + TTL_MS } satisfies Stored));
  } catch {
    /* storage full or blocked: attribution falls back to the current page */
  }
}

/** Strip query parameters that might carry personal data, keep marketing ones. */
export function cleanUrl(href: string): string {
  try {
    const u = new URL(href);
    const keep = new URLSearchParams();
    u.searchParams.forEach((v, k) => {
      if ((PARAM_KEYS as readonly string[]).includes(k) || k.startsWith('utm_')) keep.set(k, v);
    });
    const q = keep.toString();
    return `${u.origin}${u.pathname}${q ? `?${q}` : ''}`;
  } catch {
    return href.split('?')[0].slice(0, 2000);
  }
}

export function touchFromLocation(href: string, referrer: string, now = new Date()): { touch: Touch; isCampaign: boolean } {
  const touch: Touch = { landing_page: cleanUrl(href), timestamp: now.toISOString() };
  let isCampaign = false;
  try {
    const u = new URL(href);
    for (const k of PARAM_KEYS) {
      const v = u.searchParams.get(k);
      if (v) {
        touch[k] = v.slice(0, 500);
        isCampaign = true;
      }
    }
    if (referrer) {
      const r = new URL(referrer);
      if (r.hostname !== u.hostname) {
        touch.referrer = `${r.origin}${r.pathname}`;
        isCampaign = true; // external referral counts as a new touch
      }
    }
  } catch {
    /* malformed URL */
  }
  return { touch, isCampaign };
}

/**
 * Record the current page view as a marketing touch.
 * - First touch is written once (until it expires).
 * - Last touch is replaced whenever the visit carries campaign data or an external referrer.
 */
export function recordTouch(storage: Storage | null, href: string, referrer: string, now = new Date()) {
  const { touch, isCampaign } = touchFromLocation(href, referrer, now);
  if (!read(storage, FIRST_KEY)) write(storage, FIRST_KEY, touch);
  if (isCampaign || !read(storage, LAST_KEY)) write(storage, LAST_KEY, touch);
}

export function getAttribution(storage: Storage | null, fallback: Touch): { first_touch: Touch; last_touch: Touch } {
  const first = read(storage, FIRST_KEY) ?? fallback;
  const last = read(storage, LAST_KEY) ?? first;
  return { first_touch: first, last_touch: last };
}
