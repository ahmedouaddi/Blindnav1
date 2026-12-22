import type { LatLngPoint } from '../types';

/**
 * Turning a position into words a person can use.
 *
 * A latitude and a longitude are not an answer to "where am I". This asks a
 * geocoder for the street, the area and a nearby named place, and it never
 * returns coordinates to be spoken.
 *
 * It uses Google's Geocoding API v4, the same service Basira uses, with the key
 * that is compiled into this build. Results are cached: the same spot is not
 * looked up twice, and a failed lookup is cached briefly too, so a dead
 * connection does not turn into a request per fix while someone walks.
 */

export interface PlaceWords {
  /** The street, without a house number. */
  street?: string;
  /** The neighbourhood or district. */
  area?: string;
  /** The city or town. */
  city?: string;
  /** A named place at or beside the position. */
  landmark?: string;
  source: 'google' | 'openstreetmap';
}

const CACHE_KEY = 'blind_nav_place_words_v1';
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const FAILURE_TTL_MS = 60 * 1000;
const MAX_ENTRIES = 300;

type CacheEntry = { at: number; words: PlaceWords | null };

function cacheKey(point: LatLngPoint): string {
  // Four decimals is about eleven metres: two fixes in the same spot share an
  // answer, and walking a few steps does not trigger a new lookup.
  return `${point.lat.toFixed(4)},${point.lng.toFixed(4)}`;
}

function readCache(): Record<string, CacheEntry> {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CacheEntry>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeCache(entries: Record<string, CacheEntry>): void {
  try {
    const keys = Object.keys(entries);
    if (keys.length > MAX_ENTRIES) {
      keys
        .sort((a, b) => (entries[a]?.at ?? 0) - (entries[b]?.at ?? 0))
        .slice(0, keys.length - MAX_ENTRIES)
        .forEach((key) => delete entries[key]);
    }
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(entries));
  } catch {
    // Storage full or unavailable: the in-memory answer for this session is
    // enough, and losing the cache is not worth failing a lookup over.
  }
}

function cachedEntry(point: LatLngPoint): CacheEntry | undefined {
  return readCache()[cacheKey(point)];
}

/** What we already know about this spot, without asking anyone. */
export function knownWords(point: LatLngPoint): PlaceWords | null | undefined {
  const entry = cachedEntry(point);
  if (!entry) return undefined;
  const age = Date.now() - entry.at;
  if (entry.words && age < CACHE_TTL_MS) return entry.words;
  if (!entry.words && age < FAILURE_TTL_MS) return null;
  return undefined;
}

function remember(point: LatLngPoint, words: PlaceWords | null): void {
  const entries = readCache();
  entries[cacheKey(point)] = { at: Date.now(), words };
  writeCache(entries);
}

/** "Rue Tachenbacht, in Medina, Marrakesh", or null when nothing is known. */
export function describeInWords(words: PlaceWords | null | undefined): string | null {
  if (!words) return null;
  const parts: string[] = [];
  if (words.street) parts.push(words.street);
  if (words.area && words.area !== words.street) parts.push(`in ${words.area}`);
  if (words.city && words.city !== words.area) parts.push(words.city);
  if (words.landmark && words.landmark !== words.street) parts.push(`near ${words.landmark}`);
  return parts.length > 0 ? parts.join(', ') : null;
}

export async function describeLocation(point: LatLngPoint): Promise<PlaceWords | null> {
  const known = knownWords(point);
  if (known !== undefined) return known;

  const words = await fromGoogle(point);
  remember(point, words);
  return words;
}

async function fromGoogle(point: LatLngPoint): Promise<PlaceWords | null> {
  const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  if (!key) return null;
  const url =
    'https://geocode.googleapis.com/v4/geocode/location' +
    `?location.latitude=${point.lat}&location.longitude=${point.lng}` +
    `&languageCode=en&key=${encodeURIComponent(key)}`;

  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const data = (await response.json()) as {
      results?: Array<{
        addressComponents?: Array<{ longText?: string; types?: string[] }>;
      }>;
    };
    const components = data.results?.[0]?.addressComponents ?? [];
    if (components.length === 0) return null;

    const words: PlaceWords = { source: 'google' };
    for (const component of components) {
      const text = component.longText?.trim();
      const types = component.types ?? [];
      if (!text) continue;
      if (!words.street && types.includes('route')) words.street = text;
      if (
        !words.area &&
        (types.includes('sublocality') ||
          types.includes('sublocality_level_1') ||
          types.includes('neighborhood'))
      ) {
        words.area = text;
      }
      if (!words.city && (types.includes('locality') || types.includes('postal_town'))) {
        words.city = text;
      }
      if (
        !words.landmark &&
        (types.includes('point_of_interest') || types.includes('establishment') || types.includes('premise'))
      ) {
        words.landmark = text;
      }
    }
    return words.street || words.area || words.city || words.landmark ? words : null;
  } catch {
    return null;
  }
}
