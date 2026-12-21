import type { ActiveRoute, DestinationPlace, LatLngPoint, NavStep } from '../types';
import { cardinalDirection, haversineMeters } from '../utils/geo';
import { MapsLauncher, isNativeApp } from './nativeBridge';

/**
 * Where the map provider plugs in.
 *
 * The published build has no map provider and no API key. Everything that used
 * to need one goes through this file instead: a destination is handed to Google
 * Maps, which does the map and the turn-by-turn, and the app keeps the part that
 * needs no key, which is the compass, the distance, and the spoken bearing.
 *
 * The in-app Google map, when a key is compiled in, is the other provider and is
 * chosen in App.tsx by `hasGoogleMapsKey()`. No other file needs to know which
 * one is in use.
 */

export function hasGoogleMapsKey(): boolean {
  return Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);
}

const coord = (point: LatLngPoint): string => `${point.lat.toFixed(6)},${point.lng.toFixed(6)}`;

/** Android's navigation intent: opens Google Maps already in turn-by-turn mode. */
export function mapsNavigationIntent(destination: LatLngPoint): string {
  return `google.navigation:q=${coord(destination)}&mode=w`;
}

/** The cross-platform address of the same thing, used when no Maps app answers. */
export function mapsNavigationUrl(destination: LatLngPoint, origin?: LatLngPoint | null): string {
  const base = `https://www.google.com/maps/dir/?api=1&destination=${coord(destination)}&travelmode=walking`;
  return origin ? `${base}&origin=${coord(origin)}` : base;
}

export function mapsSearchUrl(query: string, near?: LatLngPoint | null): string {
  const base = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  return near ? `${base}&center=${coord(near)}` : base;
}

export function mapsPlaceUrl(place: DestinationPlace): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.name)}&query_place_id=${
    place.placeId.startsWith('osm:') ? '' : place.placeId
  }`.replace(/&query_place_id=$/, '');
}

async function openWithFallback(url: string, fallbackUrl: string): Promise<boolean> {
  if (isNativeApp()) {
    try {
      const result = await MapsLauncher.open({ url, fallbackUrl });
      return result.opened;
    } catch {
      // Fall through to the browser path below.
    }
  }
  if (typeof window !== 'undefined') {
    window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
    return true;
  }
  return false;
}

/** Open Google Maps already navigating to this destination. */
export function openMapsNavigation(destination: LatLngPoint, origin?: LatLngPoint | null): Promise<boolean> {
  return openWithFallback(mapsNavigationIntent(destination), mapsNavigationUrl(destination, origin));
}

/** Search Google Maps for a place or a category, biased to where the user is. */
export function openMapsSearch(query: string, near?: LatLngPoint | null): Promise<boolean> {
  return openWithFallback(mapsSearchUrl(query, near), mapsSearchUrl(query, near));
}

/** Show a known destination on the map, without starting navigation. */
export function openMapsPlace(place: DestinationPlace): Promise<boolean> {
  const url = mapsPlaceUrl(place);
  return openWithFallback(url, url);
}

/**
 * The route the app can work out on its own: a straight line to the destination,
 * with a single instruction. It is not a street route and it is not described as
 * one. It exists so the compass, the distance and the arrival cue keep working
 * when no routing service is configured, and so the app can say which way to
 * face before handing over to Google Maps for the actual turn-by-turn.
 */
export function buildDirectRoute(origin: LatLngPoint, destination: DestinationPlace): ActiveRoute {
  const distanceMeters = haversineMeters(origin, destination.location);
  const bearing = bearingBetween(origin, destination.location);
  const step: NavStep = {
    index: 0,
    instruction: `Head ${cardinalDirection(bearing).toLowerCase()} toward ${destination.name}`,
    maneuver: 'DEPART',
    distanceMeters,
    durationSeconds: Math.max(15, Math.round(distanceMeters / 1.25)),
    startLocation: origin,
    endLocation: destination.location,
    path: [origin, destination.location],
  };
  return {
    destination,
    steps: [step],
    fullPath: [origin, destination.location],
    totalDistanceMeters: distanceMeters,
    totalDurationSeconds: step.durationSeconds,
    computedAt: Date.now(),
  };
}

function bearingBetween(a: LatLngPoint, b: LatLngPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLng = toRad(b.lng - a.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Pull coordinates out of a Google Maps link, so a destination he found in Maps
 * can be brought back into the app for the compass and the saved places.
 */
export function parseMapsLink(raw: string): LatLngPoint | null {
  const text = raw.trim();
  if (!text) return null;

  const patterns = [
    /@(-?\d+\.\d+),(-?\d+\.\d+)/,
    /[?&]q=(-?\d+\.\d+),\s*(-?\d+\.\d+)/,
    /[?&]destination=(-?\d+\.\d+),\s*(-?\d+\.\d+)/,
    /[?&]center=(-?\d+\.\d+),\s*(-?\d+\.\d+)/,
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,
    /^(-?\d+\.\d+),\s*(-?\d+\.\d+)$/,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (!match) continue;
    const lat = Number(match[1]);
    const lng = Number(match[2]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    return { lat, lng };
  }

  return null;
}
