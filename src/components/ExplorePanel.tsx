import {
  BookOpen,
  Bus,
  Coffee,
  Landmark,
  Loader2,
  Navigation,
  Pill,
  Radio,
  ShoppingBasket,
  Stethoscope,
  Trees,
  Volume2,
} from 'lucide-react';
import type { DestinationPlace, DistanceUnit, ExploreCategoryKey, GpsState } from '../types';
import { EXPLORE_CATEGORIES } from '../services/placesService';
import {
  bearingDegrees,
  formatDistance,
  formatSpokenDistance,
  haversineMeters,
  relativeDirectionPhrase,
} from '../utils/geo';

interface ExplorePanelProps {
  gps: GpsState;
  activeCategory: ExploreCategoryKey | null;
  places: DestinationPlace[];
  loading: boolean;
  error: string | null;
  units: DistanceUnit;
  onSelectCategory: (key: ExploreCategoryKey) => void;
  onNavigateTo: (place: DestinationPlace) => void;
  onSpeakText: (text: string) => void;
  onPingPlace: (place: DestinationPlace) => void;
}

function CategoryIcon({ category }: { category: ExploreCategoryKey }) {
  const cls = 'w-6 h-6 shrink-0';
  switch (category) {
    case 'transit':
      return <Bus className={cls} aria-hidden="true" />;
    case 'pharmacy':
      return <Pill className={cls} aria-hidden="true" />;
    case 'cafe':
      return <Coffee className={cls} aria-hidden="true" />;
    case 'grocery':
      return <ShoppingBasket className={cls} aria-hidden="true" />;
    case 'hospital':
      return <Stethoscope className={cls} aria-hidden="true" />;
    case 'bank':
      return <Landmark className={cls} aria-hidden="true" />;
    case 'park':
      return <Trees className={cls} aria-hidden="true" />;
    case 'library':
      return <BookOpen className={cls} aria-hidden="true" />;
  }
}

export function ExplorePanel({
  gps,
  activeCategory,
  places,
  loading,
  error,
  units,
  onSelectCategory,
  onNavigateTo,
  onSpeakText,
  onPingPlace,
}: ExplorePanelProps) {
  const handleReadList = () => {
    if (places.length === 0 || !gps.position) return;
    const summary = places.slice(0, 5).map((p, idx) => {
      const dist = haversineMeters(gps.position!, p.location);
      const bearing = bearingDegrees(gps.position!, p.location);
      const dir = relativeDirectionPhrase(gps.headingDegrees, bearing);
      return `${idx + 1}: ${p.name}, ${formatSpokenDistance(dist, units)}, ${dir}`;
    });
    onSpeakText(`Closest results: ${summary.join('. ')}`);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[var(--fg)]">Nearby Places</h1>
        <p className="mt-1 text-sm text-[var(--fg-muted)]">
          Tap a category to discover close places. Use Ping to hear the stereo direction of any spot.
        </p>
      </div>

      {/* Tactile 2-column category grid */}
      <div className="grid grid-cols-2 gap-2.5">
        {EXPLORE_CATEGORIES.map((cat) => {
          const active = activeCategory === cat.key;
          return (
            <button
              key={cat.key}
              type="button"
              onClick={() => onSelectCategory(cat.key)}
              aria-pressed={active}
              className={`min-h-[56px] px-4 py-3 rounded-2xl border-2 font-bold text-base flex items-center gap-3 active:scale-[0.98] transition-all ${
                active
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                  : 'bg-[var(--surface-elevated)] text-[var(--fg)] border-[var(--border)] hover:border-[var(--accent)]'
              }`}
            >
              <CategoryIcon category={cat.key} />
              <span className="truncate">{cat.label}</span>
            </button>
          );
        })}
      </div>

      {loading && (
        <div
          className="p-6 rounded-2xl bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center gap-3 text-base text-[var(--fg-muted)]"
          aria-live="polite"
        >
          <Loader2 className="w-5 h-5 animate-spin text-[var(--accent)]" aria-hidden="true" />
          Scanning nearby places…
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-[var(--danger-bg)] border-2 border-[var(--danger)] text-sm text-[var(--danger)]"
        >
          {error}
        </div>
      )}

      {!loading && places.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[var(--fg)]">
              {places.length} nearby places
            </h2>
            <button
              type="button"
              onClick={handleReadList}
              className="min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-elevated)] border-2 border-[var(--border-strong)] text-sm font-bold text-[var(--fg)] inline-flex items-center gap-2 hover:bg-[var(--surface-hover)] active:scale-[0.98] transition-all whitespace-nowrap"
            >
              <Volume2 className="w-4 h-4" aria-hidden="true" />
              Read List
            </button>
          </div>

          <ul className="space-y-2.5">
            {places.map((place, idx) => {
              const dist = gps.position ? haversineMeters(gps.position, place.location) : null;
              const bearing = gps.position ? bearingDegrees(gps.position, place.location) : null;
              const dirPhrase =
                bearing !== null ? relativeDirectionPhrase(gps.headingDegrees, bearing) : null;

              return (
                <li
                  key={place.placeId}
                  className="p-4 rounded-2xl bg-[var(--surface-elevated)] border-2 border-[var(--border)] space-y-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-bold text-[var(--fg)] leading-snug">
                        {idx + 1}. {place.name}
                      </h3>
                      {dist !== null && (
                        <span className="font-mono-num text-base font-bold text-[var(--accent)] shrink-0">
                          {formatDistance(dist, units)}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-[var(--fg-muted)]">
                      {dirPhrase ? `${dirPhrase}` : ''}
                      {typeof place.rating === 'number' ? ` · ${place.rating.toFixed(1)} stars` : ''}
                    </p>
                    {place.address && (
                      <p className="mt-0.5 text-xs text-[var(--fg-muted)] truncate">{place.address}</p>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => onPingPlace(place)}
                      aria-label={`Ping direction to ${place.name}`}
                      className="min-h-[46px] px-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border-strong)] text-xs font-bold text-[var(--fg)] inline-flex items-center justify-center gap-1.5 hover:bg-[var(--surface-hover)] active:scale-[0.97] transition-all"
                    >
                      <Radio className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                      Ping
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const spoken = `${place.name}. ${
                          dist !== null ? formatSpokenDistance(dist, units) : ''
                        }${dirPhrase ? `, ${dirPhrase}` : ''}.${
                          place.address ? ` Address: ${place.address}.` : ''
                        }`;
                        onSpeakText(spoken);
                      }}
                      className="min-h-[46px] px-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border-strong)] text-xs font-bold text-[var(--fg)] inline-flex items-center justify-center gap-1.5 hover:bg-[var(--surface-hover)] active:scale-[0.97] transition-all"
                    >
                      <Volume2 className="w-4 h-4" aria-hidden="true" />
                      Speak
                    </button>

                    <button
                      type="button"
                      onClick={() => onNavigateTo(place)}
                      className="min-h-[46px] px-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[var(--accent-hover)] active:scale-[0.97] transition-all"
                    >
                      <Navigation className="w-4 h-4" aria-hidden="true" />
                      Go
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {!loading && activeCategory && places.length === 0 && !error && (
        <div className="p-5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-center text-sm text-[var(--fg-muted)]">
          No places found for this category nearby. Try another category.
        </div>
      )}
    </div>
  );
}
