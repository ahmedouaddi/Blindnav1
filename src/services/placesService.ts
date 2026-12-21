import type { DestinationPlace, ExploreCategoryKey, LatLngPoint } from '../types';
import { formatPrimaryType, haversineMeters } from '../utils/geo';

export function checkAndNotifyQuotaError(err: unknown): boolean {
  if (!err) return false;
  const text =
    typeof err === 'string'
      ? err
      : err instanceof Error
        ? `${err.name} ${err.message}`
        : JSON.stringify(err);
  const upper = text.toUpperCase();
  if (
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('OVER_QUERY_LIMIT') ||
    upper.includes('OVERQUOTAMAPERROR') ||
    upper.includes('QUOTAEXCEEDEDERROR') ||
    upper.includes('QUOTA EXCEEDED') ||
    text.includes('429')
  ) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    return true;
  }
  return false;
}

export const EXPLORE_CATEGORIES: Array<{
  key: ExploreCategoryKey;
  label: string;
  types: string[];
}> = [
  { key: 'transit', label: 'Transit', types: ['bus_stop', 'subway_station', 'train_station', 'transit_station'] },
  { key: 'pharmacy', label: 'Pharmacy', types: ['pharmacy', 'drugstore'] },
  { key: 'cafe', label: 'Cafe', types: ['cafe', 'coffee_shop', 'bakery'] },
  { key: 'grocery', label: 'Grocery', types: ['supermarket', 'grocery_store', 'convenience_store'] },
  { key: 'hospital', label: 'Hospital', types: ['hospital', 'urgent_care_center', 'doctor'] },
  { key: 'bank', label: 'ATM / Bank', types: ['atm', 'bank'] },
  { key: 'park', label: 'Park', types: ['park', 'plaza'] },
  { key: 'library', label: 'Library', types: ['library'] },
];

const DEST_FIELDS = [
  'id',
  'displayName',
  'location',
  'formattedAddress',
  'rating',
  'userRatingCount',
  'googleMapsURI',
  'websiteURI',
  'editorialSummary',
  'primaryType',
] as const;

function toDestinationPlace(place: google.maps.places.Place): DestinationPlace | null {
  if (!place.id || !place.location || !place.displayName) return null;
  const lat = typeof place.location.lat === 'function' ? place.location.lat() : Number(place.location.lat);
  const lng = typeof place.location.lng === 'function' ? place.location.lng() : Number(place.location.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  return {
    placeId: place.id,
    name: place.displayName,
    address: place.formattedAddress ?? undefined,
    location: { lat, lng },
    rating: typeof place.rating === 'number' ? place.rating : undefined,
    userRatingCount: typeof place.userRatingCount === 'number' ? place.userRatingCount : undefined,
    primaryType: formatPrimaryType(place.primaryType),
    googleMapsURI: place.googleMapsURI ?? undefined,
    websiteURI: place.websiteURI ?? undefined,
    editorialSummary: place.editorialSummary ?? undefined,
  };
}

export async function searchNearbyCategory(
  placesLib: google.maps.PlacesLibrary,
  center: LatLngPoint,
  categoryKey: ExploreCategoryKey
): Promise<{ places: DestinationPlace[]; error: string | null }> {
  const cat = EXPLORE_CATEGORIES.find((c) => c.key === categoryKey);
  if (!cat) return { places: [], error: 'Unknown category.' };

  try {
    const { places } = await placesLib.Place.searchNearby({
      fields: [...DEST_FIELDS],
      locationRestriction: { center, radius: 1800 },
      includedPrimaryTypes: cat.types,
      maxResultCount: 10,
      rankPreference: placesLib.SearchNearbyRankPreference.DISTANCE,
    });

    const mapped = (places ?? [])
      .map(toDestinationPlace)
      .filter((p): p is DestinationPlace => p !== null)
      .sort((a, b) => haversineMeters(center, a.location) - haversineMeters(center, b.location));

    return { places: mapped, error: null };
  } catch (err) {
    const quota = checkAndNotifyQuotaError(err);
    // Fallback to Text Search if a specific type returns an error
    try {
      const { places } = await placesLib.Place.searchByText({
        textQuery: cat.label,
        fields: [...DEST_FIELDS],
        locationBias: { center, radius: 1800 },
        maxResultCount: 10,
      });
      const mapped = (places ?? [])
        .map(toDestinationPlace)
        .filter((p): p is DestinationPlace => p !== null)
        .sort((a, b) => haversineMeters(center, a.location) - haversineMeters(center, b.location));
      return { places: mapped, error: null };
    } catch (fallbackErr) {
      checkAndNotifyQuotaError(fallbackErr);
      return {
        places: [],
        error: quota
          ? 'Google Maps Platform quota reached for place searches.'
          : 'Unable to find nearby places right now. Please try again.',
      };
    }
  }
}

export async function searchDestinationByQuery(
  placesLib: google.maps.PlacesLibrary,
  query: string,
  near: LatLngPoint | null
): Promise<DestinationPlace | null> {
  const trimmed = query.trim();
  if (!trimmed) return null;
  try {
    const req: google.maps.places.SearchByTextRequest = {
      textQuery: trimmed,
      fields: [...DEST_FIELDS],
      maxResultCount: 1,
    };
    if (near) {
      req.locationBias = { center: near, radius: 5000 };
    }
    const { places } = await placesLib.Place.searchByText(req);
    const first = places?.[0];
    return first ? toDestinationPlace(first) : null;
  } catch (err) {
    checkAndNotifyQuotaError(err);
    return null;
  }
}

export async function fetchDestinationById(
  placesLib: google.maps.PlacesLibrary,
  placeId: string
): Promise<DestinationPlace | null> {
  try {
    const place = new placesLib.Place({ id: placeId });
    await place.fetchFields({ fields: [...DEST_FIELDS] });
    return toDestinationPlace(place);
  } catch (err) {
    checkAndNotifyQuotaError(err);
    return null;
  }
}
