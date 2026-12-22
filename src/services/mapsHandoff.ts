import type { LatLngPoint } from '../types';
import { MapsLauncher, isNativeApp } from './nativeBridge';

/**
 * Handing a destination to Google Maps.
 *
 * The app does its own map, search and walking directions now. This stays for
 * one thing: the "Start in Google Maps" button, which opens Google's own
 * turn-by-turn, the way a driver would use it, when someone would rather hear
 * Google's voice than ours.
 */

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

/** Open Google Maps already navigating to this destination. */
export async function openMapsNavigation(
  destination: LatLngPoint,
  origin?: LatLngPoint | null
): Promise<boolean> {
  const intent = mapsNavigationIntent(destination);
  const web = mapsNavigationUrl(destination, origin);

  if (isNativeApp()) {
    try {
      const result = await MapsLauncher.open({ url: intent, fallbackUrl: web });
      return result.opened;
    } catch {
      // Fall through to the browser path below.
    }
  }
  if (typeof window !== 'undefined') {
    window.open(web, '_blank', 'noopener,noreferrer');
    return true;
  }
  return false;
}
