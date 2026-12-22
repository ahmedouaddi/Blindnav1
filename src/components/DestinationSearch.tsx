import { useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { Loader2, MapPin, Search, X } from 'lucide-react';
import type { DestinationPlace, DistanceUnit, LatLngPoint, SavedPlace } from '../types';
import { checkAndNotifyQuotaError } from '../services/placesService';
import { formatPrimaryType } from '../utils/geo';

interface DestinationSearchProps {
  origin: LatLngPoint | null;
  placeholder?: string;
  savedPlaces?: SavedPlace[];
  units?: DistanceUnit;
  onSelectDestination: (place: DestinationPlace) => void;
}

/** Where do you want to go: Google's autocomplete, inside the app. */
export function DestinationSearch(props: DestinationSearchProps) {
  return <GoogleDestinationSearch {...props} />;
}

interface PredictionRow {
  id: string;
  primary: string;
  secondary: string;
  prediction: google.maps.places.PlacePrediction;
}

function GoogleDestinationSearch({
  origin,
  placeholder = 'Search destination or address',
  onSelectDestination,
}: DestinationSearchProps) {
  const placesLib = useMapsLibrary('places');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PredictionRow[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const tokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastKeyRef = useRef('');
  const originRef = useRef(origin);
  originRef.current = origin;

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const trimmed = query.trim();
  const ready = Boolean(placesLib);

  useEffect(() => {
    if (!ready || !placesLib) return;
    if (trimmed.length < 2) {
      setResults([]);
      setLoading(false);
      setError(null);
      return;
    }
    if (trimmed === lastKeyRef.current) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        if (!tokenRef.current) {
          tokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const request: google.maps.places.AutocompleteRequest = {
          input: trimmed,
          sessionToken: tokenRef.current,
        };
        if (originRef.current) {
          request.origin = originRef.current;
          request.locationBias = { center: originRef.current, radius: 10000 };
        }

        const { suggestions } = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions(request);
        if (cancelled) return;
        lastKeyRef.current = trimmed;

        const mapped: PredictionRow[] = [];
        for (const s of suggestions ?? []) {
          const pp = s.placePrediction;
          if (!pp) continue;
          mapped.push({
            id: pp.placeId || pp.text.toString(),
            primary: pp.mainText?.toString() || pp.text.toString(),
            secondary: pp.secondaryText?.toString() || '',
            prediction: pp,
          });
        }
        setResults(mapped);
        setOpen(true);
      } catch (err) {
        if (cancelled) return;
        lastKeyRef.current = trimmed;
        const quota = checkAndNotifyQuotaError(err);
        setError(quota ? 'Google Maps quota reached.' : 'Could not load destination suggestions.');
        setResults([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [trimmed, ready, placesLib]);

  const handleChoose = async (row: PredictionRow) => {
    setLoading(true);
    setError(null);
    setOpen(false);
    try {
      const place = row.prediction.toPlace();
      await place.fetchFields({
        fields: [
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
        ],
      });
      if (placesLib) {
        tokenRef.current = new placesLib.AutocompleteSessionToken();
      }
      if (!place.location) {
        setError('This place does not have map coordinates.');
        return;
      }
      const lat = typeof place.location.lat === 'function' ? place.location.lat() : Number(place.location.lat);
      const lng = typeof place.location.lng === 'function' ? place.location.lng() : Number(place.location.lng);

      onSelectDestination({
        placeId: place.id || row.id,
        name: place.displayName || row.primary,
        address: place.formattedAddress ?? (row.secondary || undefined),
        location: { lat, lng },
        rating: typeof place.rating === 'number' ? place.rating : undefined,
        userRatingCount: typeof place.userRatingCount === 'number' ? place.userRatingCount : undefined,
        primaryType: formatPrimaryType(place.primaryType),
        googleMapsURI: place.googleMapsURI ?? undefined,
        websiteURI: place.websiteURI ?? undefined,
        editorialSummary: place.editorialSummary ?? undefined,
      });

      setQuery('');
      setResults([]);
      lastKeyRef.current = '';
    } catch (err) {
      checkAndNotifyQuotaError(err);
      setError('Unable to load destination details.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <label htmlFor="blind-nav-dest-input" className="block text-sm font-bold text-[var(--fg)] mb-2">
        Where do you want to go?
      </label>
      <div className="relative">
        <Search
          className="w-5 h-5 text-[var(--fg-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <input
          id="blind-nav-dest-input"
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open && e.target.value.trim().length >= 2) setOpen(true);
          }}
          onFocus={() => {
            if (results.length > 0) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
          }}
          placeholder={placeholder}
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={open && results.length > 0}
          className="w-full min-h-[52px] pl-11 pr-11 text-base bg-[var(--surface-elevated)] text-[var(--fg)] border-2 border-[var(--border)] rounded-xl placeholder:text-[var(--fg-muted)]/70 focus:border-[var(--accent)] focus:outline-none transition-colors"
        />
        {(query || loading) && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setResults([]);
              setOpen(false);
              lastKeyRef.current = '';
            }}
            aria-label="Clear destination search"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-[var(--fg-muted)] hover:text-[var(--fg)]"
          >
            {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <X className="w-5 h-5" />}
          </button>
        )}
      </div>

      {error && (
        <p className="mt-2 text-sm text-[var(--danger)]" role="alert">
          {error}
        </p>
      )}

      {open && results.length > 0 && (
        <ul
          role="listbox"
          aria-label="Destination suggestions"
          className="mt-2 z-40 bg-[var(--surface-elevated)] border-2 border-[var(--border-strong)] rounded-xl overflow-hidden shadow-xl max-h-80 overflow-y-auto"
        >
          {results.map((row) => (
            <li key={row.id} role="option" aria-selected={false}>
              <button
                type="button"
                onClick={() => void handleChoose(row)}
                className="w-full min-h-[56px] text-left px-4 py-3 flex items-start gap-3 hover:bg-[var(--surface-hover)] border-b border-[var(--border)] last:border-b-0 transition-colors"
              >
                <MapPin className="w-5 h-5 text-[var(--accent)] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-base font-bold text-[var(--fg)] leading-snug">{row.primary}</div>
                  {row.secondary && (
                    <div className="text-sm text-[var(--fg-muted)] truncate">{row.secondary}</div>
                  )}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

