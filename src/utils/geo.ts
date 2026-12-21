import type { DistanceUnit, LatLngPoint } from '../types';

const EARTH_RADIUS_M = 6371000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function haversineMeters(a: LatLngPoint, b: LatLngPoint): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Forward compass bearing from point a to point b in degrees [0, 360) */
export function bearingDegrees(a: LatLngPoint, b: LatLngPoint): number {
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLng = toRad(b.lng - a.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

const CARDINALS = [
  'North',
  'Northeast',
  'East',
  'Southeast',
  'South',
  'Southwest',
  'West',
  'Northwest',
];

export function cardinalDirection(degrees: number): string {
  const normalized = ((degrees % 360) + 360) % 360;
  const idx = Math.round(normalized / 45) % 8;
  return CARDINALS[idx];
}

/**
 * Relative clock-face direction (1 to 12 o'clock) from user's heading to a target bearing.
 * Gold standard spatial cue for blind and low-vision orientation.
 */
export function clockFaceDirection(userHeading: number, targetBearing: number): number {
  const diff = ((targetBearing - userHeading) % 360 + 360) % 360;
  const hour = Math.round(diff / 30);
  return hour === 0 || hour === 12 ? 12 : hour;
}

export function relativeDirectionPhrase(userHeading: number | null, targetBearing: number): string {
  if (userHeading === null || !Number.isFinite(userHeading)) {
    return `${cardinalDirection(targetBearing)} (${Math.round(targetBearing)}°)`;
  }
  const clock = clockFaceDirection(userHeading, targetBearing);
  if (clock === 12) return 'straight ahead (12 o’clock)';
  if (clock === 6) return 'behind you (6 o’clock)';
  const side = clock >= 1 && clock <= 5 ? 'to your right' : 'to your left';
  return `${clock} o’clock, ${side}`;
}

export function formatDistance(meters: number, unit: DistanceUnit): string {
  if (!Number.isFinite(meters) || meters < 0) return unit === 'metric' ? '0 m' : '0 ft';
  if (unit === 'imperial') {
    const feet = meters * 3.28084;
    if (feet < 1000) {
      return `${Math.max(10, Math.round(feet / 10) * 10)} ft`;
    }
    return `${(meters / 1609.344).toFixed(1)} mi`;
  }
  if (meters < 1000) {
    return `${Math.max(5, Math.round(meters / 5) * 5)} m`;
  }
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatSpokenDistance(meters: number, unit: DistanceUnit): string {
  if (!Number.isFinite(meters) || meters <= 4) return 'right here';
  if (unit === 'imperial') {
    const feet = meters * 3.28084;
    if (feet < 1000) {
      return `${Math.max(10, Math.round(feet / 10) * 10)} feet`;
    }
    const miles = meters / 1609.344;
    return `${miles.toFixed(1)} miles`;
  }
  if (meters < 1000) {
    return `${Math.max(5, Math.round(meters / 5) * 5)} meters`;
  }
  const km = meters / 1000;
  return `${km.toFixed(1)} kilometers`;
}

export function formatDuration(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem === 0 ? `${hrs} hr` : `${hrs} hr ${rem} min`;
}

/** Approximate perpendicular distance in meters from a point to a polyline segment */
function distanceToSegmentMeters(p: LatLngPoint, a: LatLngPoint, b: LatLngPoint): number {
  const cosLat = Math.cos(toRad(p.lat));
  const px = (p.lng - a.lng) * cosLat * 111320;
  const py = (p.lat - a.lat) * 110540;
  const bx = (b.lng - a.lng) * cosLat * 111320;
  const by = (b.lat - a.lat) * 110540;
  const lenSq = bx * bx + by * by;
  if (lenSq === 0) return Math.hypot(px, py);
  const t = Math.max(0, Math.min(1, (px * bx + py * by) / lenSq));
  return Math.hypot(px - t * bx, py - t * by);
}

export function distanceToPolylineMeters(point: LatLngPoint, path: LatLngPoint[]): number {
  if (path.length === 0) return 0;
  if (path.length === 1) return haversineMeters(point, path[0]);
  let min = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const d = distanceToSegmentMeters(point, path[i], path[i + 1]);
    if (d < min) min = d;
  }
  return min;
}

export function stripHtml(raw: string): string {
  return raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

export function normalizeManeuverLabel(maneuver: string): string {
  const upper = (maneuver || 'STRAIGHT').toUpperCase();
  if (upper.includes('SHARP_LEFT')) return 'Sharp left';
  if (upper.includes('SLIGHT_LEFT')) return 'Slight left';
  if (upper.includes('UTURN_LEFT')) return 'U-turn left';
  if (upper.includes('LEFT')) return 'Turn left';
  if (upper.includes('SHARP_RIGHT')) return 'Sharp right';
  if (upper.includes('SLIGHT_RIGHT')) return 'Slight right';
  if (upper.includes('UTURN_RIGHT')) return 'U-turn right';
  if (upper.includes('RIGHT')) return 'Turn right';
  if (upper.includes('DEPART')) return 'Head out';
  if (upper.includes('ARRIVE')) return 'Arrive';
  if (upper.includes('ROUNDABOUT')) return 'Roundabout';
  return 'Continue straight';
}

export function buildGoogleMapsShareUrl(point: LatLngPoint): string {
  return `https://www.google.com/maps/search/?api=1&query=${point.lat.toFixed(6)},${point.lng.toFixed(6)}`;
}

export function buildGoogleMapsDirectionsUrl(origin: LatLngPoint, destination: LatLngPoint): string {
  return `https://www.google.com/maps/dir/?api=1&origin=${origin.lat.toFixed(6)},${origin.lng.toFixed(
    6
  )}&destination=${destination.lat.toFixed(6)},${destination.lng.toFixed(6)}&travelmode=walking`;
}

export function formatPrimaryType(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  return raw
    .split('_')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}
