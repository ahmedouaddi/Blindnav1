import type { ActiveRoute, DistanceUnit, GpsState, SavedPlace } from '../types';
import {
  bearingDegrees,
  cardinalDirection,
  formatSpokenDistance,
  haversineMeters,
  relativeDirectionPhrase,
} from '../utils/geo';
import { describeInWords, describeLocation } from './reverseGeocode';

/**
 * What the app can say about where you are, in words.
 *
 * It never speaks a latitude or a longitude: two numbers are not an answer to
 * "where am I" for someone who cannot see the screen. It says the street, the
 * area and the nearest named place, then how far the places he saved are and
 * which way to face for them.
 *
 * When no geocoder can be reached it says that plainly and still gives him what
 * the phone does know: how far away his places are and in which direction.
 */
export async function localOrientationAnswer(input: {
  mode: 'assist' | 'where_am_i';
  gps: GpsState;
  savedPlaces: SavedPlace[];
  activeRoute: ActiveRoute | null;
  units: DistanceUnit;
}): Promise<string> {
  const { gps, savedPlaces, activeRoute, units } = input;

  if (!gps.position || gps.source === 'fallback') {
    return 'I do not have a location fix yet. Give me a moment, or press Find my location, and ask me again.';
  }

  const parts: string[] = [];
  const words = await describeLocation(gps.position);
  const described = describeInWords(words);

  if (described) {
    parts.push(`You are at ${described}.`);
  } else {
    parts.push('I cannot name the street right now: the place lookup did not answer.');
  }

  if (gps.headingDegrees !== null) {
    parts.push(`You are facing ${cardinalDirection(gps.headingDegrees)}.`);
  }

  if (gps.accuracyMeters && gps.accuracyMeters > 30) {
    parts.push(
      `Your position is only accurate to about ${formatSpokenDistance(gps.accuracyMeters, units)}, so treat it as a rough idea.`
    );
  }

  const nearby = savedPlaces
    .map((place) => ({ place, distance: haversineMeters(gps.position!, place.location) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 2);

  if (nearby.length > 0) {
    const describedPlaces = nearby.map(({ place, distance }) => {
      const bearing = bearingDegrees(gps.position!, place.location);
      const direction = relativeDirectionPhrase(gps.headingDegrees, bearing);
      return `${place.label}, ${formatSpokenDistance(distance, units)} away, ${direction}`;
    });
    parts.push(`Your saved places: ${describedPlaces.join('; ')}.`);
  }

  if (activeRoute) {
    const distance = haversineMeters(gps.position, activeRoute.destination.location);
    parts.push(
      `You are ${formatSpokenDistance(distance, units)} from ${activeRoute.destination.name}.`
    );
  }

  if (!described) {
    parts.push(
      'Open Google Maps from this screen and it will show the street you are on and what is around you.'
    );
  }

  return parts.join(' ');
}
