import type { ActiveRoute, DistanceUnit, GpsState, SavedPlace } from '../types';
import {
  bearingDegrees,
  cardinalDirection,
  formatSpokenDistance,
  haversineMeters,
  relativeDirectionPhrase,
} from '../utils/geo';

/**
 * What the app can say about where you are without asking anyone.
 *
 * The orientation assistant used to be a call to a language model behind a
 * server that needed a key. With no key there is no server, so this answers from
 * the two things the phone already has: its own GPS fix, and the places the user
 * saved. It says plainly what it does not know, and points at Google Maps for
 * the street names and the surroundings.
 */
export function localOrientationAnswer(input: {
  mode: 'assist' | 'where_am_i';
  gps: GpsState;
  savedPlaces: SavedPlace[];
  activeRoute: ActiveRoute | null;
  units: DistanceUnit;
}): string {
  const { gps, savedPlaces, activeRoute, units } = input;

  if (!gps.position || gps.source === 'fallback') {
    return 'I do not have a location fix yet. Give me a moment, or press Find my location, and ask me again.';
  }

  const parts: string[] = [];
  const accuracy =
    gps.accuracyMeters && gps.accuracyMeters > 0
      ? `, accurate to about ${formatSpokenDistance(gps.accuracyMeters, units)}`
      : '';
  parts.push(
    `You are at latitude ${gps.position.lat.toFixed(5)}, longitude ${gps.position.lng.toFixed(5)}${accuracy}.`
  );

  if (gps.headingDegrees !== null) {
    parts.push(`You are facing ${cardinalDirection(gps.headingDegrees)}.`);
  }

  const nearby = savedPlaces
    .map((place) => ({ place, distance: haversineMeters(gps.position!, place.location) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 3);

  if (nearby.length > 0) {
    const described = nearby.map(({ place, distance }) => {
      const bearing = bearingDegrees(gps.position!, place.location);
      const direction = relativeDirectionPhrase(gps.headingDegrees, bearing);
      return `${place.label} is ${formatSpokenDistance(distance, units)} away, ${direction}`;
    });
    parts.push(`From your saved places: ${described.join('; ')}.`);
  }

  if (activeRoute) {
    const distance = haversineMeters(gps.position, activeRoute.destination.location);
    parts.push(
      `You are ${formatSpokenDistance(distance, units)} from ${activeRoute.destination.name}.`
    );
  }

  parts.push(
    'I cannot see the street names or what is around you without a map service. Open Google Maps from this screen and it will show you, and read it out with your screen reader.'
  );

  return parts.join(' ');
}
