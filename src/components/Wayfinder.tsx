import { ExternalLink, MapPin, Navigation, Radio, Target } from 'lucide-react';
import type { ActiveRoute, DestinationPlace, DistanceUnit, GpsState } from '../types';
import {
  bearingDegrees,
  cardinalDirection,
  formatDistance,
  formatSpokenDistance,
  haversineMeters,
  relativeDirectionPhrase,
} from '../utils/geo';
import { CompassDial } from './CompassDial';

interface WayfinderProps {
  gps: GpsState;
  destination: DestinationPlace | null;
  route: ActiveRoute | null;
  units: DistanceUnit;
  audioBeacon: boolean;
  onToggleBeacon: () => void;
  onOpenMaps: () => void;
  onPingCompass: () => void;
  onRequestGps: () => void;
}

/**
 * The view that replaces the map in the keyless build.
 *
 * There are no map tiles here on purpose: tiles need a provider and a key. What
 * is left is the part that actually orients someone who cannot see the screen,
 * which is the bearing to the destination, how far it is, and a sound that moves
 * to the side the destination is on. The turn-by-turn itself is handed to
 * Google Maps with one button.
 */
export function Wayfinder({
  gps,
  destination,
  route,
  units,
  audioBeacon,
  onToggleBeacon,
  onOpenMaps,
  onPingCompass,
  onRequestGps,
}: WayfinderProps) {
  const targetBearing =
    gps.position && destination ? bearingDegrees(gps.position, destination.location) : null;
  const distanceMeters =
    gps.position && destination ? haversineMeters(gps.position, destination.location) : null;

  const distanceLabel =
    distanceMeters !== null ? formatDistance(distanceMeters, units) : undefined;
  const spokenDistance =
    distanceMeters !== null ? formatSpokenDistance(distanceMeters, units) : null;
  const relative =
    targetBearing !== null ? relativeDirectionPhrase(gps.headingDegrees, targetBearing) : null;
  const cardinal = targetBearing !== null ? cardinalDirection(targetBearing) : null;

  return (
    <div className="w-full h-full flex flex-col items-center justify-center gap-5 p-5 bg-[var(--surface)] text-center overflow-y-auto">
      {!destination ? (
        <div className="max-w-sm space-y-3">
          <Target className="w-10 h-10 mx-auto text-[var(--accent)]" aria-hidden="true" />
          <h2 className="text-xl font-bold text-[var(--fg)]">No destination yet</h2>
          <p className="text-sm text-[var(--fg-muted)]">
            Choose a saved place, or search for somewhere. Blind Nav points you at it and then hands
            the walk to Google Maps for the turn-by-turn.
          </p>
          {gps.source !== 'gps' && (
            <button
              type="button"
              onClick={onRequestGps}
              className="min-h-[48px] px-4 rounded-xl bg-[var(--surface-elevated)] border-2 border-[var(--border-strong)] text-[var(--fg)] font-bold text-sm inline-flex items-center gap-2 hover:border-[var(--accent)]"
            >
              <MapPin className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
              Find my location
            </button>
          )}
        </div>
      ) : (
        <>
          <CompassDial
            headingDegrees={gps.headingDegrees}
            targetBearingDegrees={targetBearing}
            distanceLabel={distanceLabel}
            onTapDial={onPingCompass}
          />

          <div className="space-y-1.5 max-w-sm">
            <h2 className="text-lg font-bold text-[var(--fg)] leading-tight">{destination.name}</h2>
            {destination.address && (
              <p className="text-sm text-[var(--fg-muted)]">{destination.address}</p>
            )}
            <p className="text-3xl font-bold text-[var(--accent)] font-mono-num" aria-live="polite">
              {distanceLabel ?? 'Waiting for GPS'}
            </p>
            {relative && (
              <p className="text-base font-bold text-[var(--fg)]">
                {relative}
                {cardinal ? ` · ${cardinal}` : ''}
              </p>
            )}
            {spokenDistance && relative && (
              <p className="sr-only">
                {destination.name} is {spokenDistance} away, {relative}.
              </p>
            )}
          </div>

          <div className="w-full max-w-sm space-y-2.5">
            <button
              type="button"
              onClick={onOpenMaps}
              className="w-full min-h-[64px] px-4 rounded-2xl bg-[var(--accent)] text-[var(--accent-fg)] font-bold text-base flex items-center justify-center gap-2 hover:bg-[var(--accent-hover)] active:scale-[0.98] transition-all"
            >
              <Navigation className="w-5 h-5" aria-hidden="true" />
              Start turn-by-turn in Google Maps
            </button>

            <button
              type="button"
              onClick={onToggleBeacon}
              aria-pressed={audioBeacon}
              className={`w-full min-h-[52px] px-4 rounded-xl border-2 font-bold text-sm flex items-center justify-center gap-2 transition-colors ${
                audioBeacon
                  ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--accent)]'
                  : 'bg-[var(--surface-elevated)] border-[var(--border-strong)] text-[var(--fg)]'
              }`}
            >
              <Radio className="w-4 h-4" aria-hidden="true" />
              {audioBeacon ? 'Sound beacon on' : 'Sound beacon off'}
            </button>

            <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
              Google Maps does the map and the walking directions. Blind Nav keeps the compass, the
              distance, and the sound that points to it.
              <ExternalLink className="w-3 h-3 inline ml-1" aria-hidden="true" />
            </p>
          </div>

          {route && route.steps.length > 1 && (
            <p className="text-xs text-[var(--fg-muted)] max-w-sm">
              {route.steps.length} steps in the current route.
            </p>
          )}
        </>
      )}
    </div>
  );
}
