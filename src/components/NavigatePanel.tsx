import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bookmark,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CornerUpLeft,
  CornerUpRight,
  ExternalLink,
  Flag,
  LocateFixed,
  Navigation,
  Play,
  Radio,
  RotateCcw,
  Square,
  Volume2,
} from 'lucide-react';
import type {
  ActiveRoute,
  DestinationPlace,
  DistanceUnit,
  GpsState,
  SavedPlace,
} from '../types';
import {
  bearingDegrees,
  buildGoogleMapsDirectionsUrl,
  cardinalDirection,
  formatDistance,
  formatDuration,
  haversineMeters,
  relativeDirectionPhrase,
} from '../utils/geo';
import { DestinationSearch } from './DestinationSearch';
import { openMapsNavigation } from '../services/mapsHandoff';
import { CompassDial } from './CompassDial';

interface NavigatePanelProps {
  gps: GpsState;
  activeDestination: DestinationPlace | null;
  activeRoute: ActiveRoute | null;
  routeError: string | null;
  currentStepIndex: number;
  offRouteMeters: number | null;
  hasArrived: boolean;
  simulating: boolean;
  audioBeacon: boolean;
  savedPlaces: SavedPlace[];
  units: DistanceUnit;
  onSelectDestination: (place: DestinationPlace) => void;
  onSelectSavedPlace: (saved: SavedPlace) => void;
  onToggleGpsTracking: () => void;
  onToggleBeacon: () => void;
  onPingCompass: () => void;
  onWhereAmI: () => void;
  onRequestGps: () => void;
  onRepeatInstruction: () => void;
  onStepChange: (nextIndex: number) => void;
  onStopNavigation: () => void;
  onRecalculateRoute: () => void;
  onToggleSimulation: () => void;
  onSaveCurrentDestination: () => void;
}

function ManeuverIcon({ maneuver, className }: { maneuver: string; className?: string }) {
  const m = (maneuver || '').toUpperCase();
  if (m.includes('ARRIVE')) return <Flag className={className} aria-hidden="true" />;
  if (m.includes('SHARP_LEFT') || m.includes('SLIGHT_LEFT') || m.includes('LEFT')) {
    return m.includes('SLIGHT') ? (
      <CornerUpLeft className={className} aria-hidden="true" />
    ) : (
      <ArrowLeft className={className} aria-hidden="true" />
    );
  }
  if (m.includes('SHARP_RIGHT') || m.includes('SLIGHT_RIGHT') || m.includes('RIGHT')) {
    return m.includes('SLIGHT') ? (
      <CornerUpRight className={className} aria-hidden="true" />
    ) : (
      <ArrowRight className={className} aria-hidden="true" />
    );
  }
  if (m.includes('UTURN')) return <RotateCcw className={className} aria-hidden="true" />;
  return <ArrowUp className={className} aria-hidden="true" />;
}

export function NavigatePanel({
  gps,
  activeDestination,
  activeRoute,
  routeError,
  currentStepIndex,
  offRouteMeters,
  hasArrived,
  simulating,
  audioBeacon,
  savedPlaces,
  units,
  onSelectDestination,
  onSelectSavedPlace,
  onToggleGpsTracking,
  onToggleBeacon,
  onPingCompass,
  onWhereAmI,
  onRequestGps,
  onRepeatInstruction,
  onStepChange,
  onStopNavigation,
  onRecalculateRoute,
  onToggleSimulation,
  onSaveCurrentDestination,
}: NavigatePanelProps) {
  const [showAllSteps, setShowAllSteps] = useState(false);

  const currentStep = activeRoute?.steps?.[currentStepIndex] ?? null;
  const distToTurn =
    currentStep && gps.position
      ? haversineMeters(gps.position, currentStep.endLocation)
      : currentStep?.distanceMeters ?? 0;

  const targetBearing =
    currentStep && gps.position
      ? bearingDegrees(gps.position, currentStep.endLocation)
      : null;

  const clockCue =
    targetBearing !== null
      ? relativeDirectionPhrase(gps.headingDegrees, targetBearing)
      : null;

  const distToDest =
    activeRoute && gps.position
      ? haversineMeters(gps.position, activeRoute.destination.location)
      : activeRoute?.totalDistanceMeters ?? 0;

  const progressPct =
    activeRoute && activeRoute.steps.length > 0
      ? Math.round(((currentStepIndex + (hasArrived ? 1 : 0.15)) / activeRoute.steps.length) * 100)
      : 0;

  return (
    <div className="space-y-5">
      {/* Off-Route Assertive Alert */}
      {offRouteMeters !== null && offRouteMeters > 35 && activeRoute && !hasArrived && (
        <div
          role="alert"
          aria-live="assertive"
          className="p-4 rounded-2xl bg-[var(--danger-bg)] border-2 border-[var(--danger)] space-y-3"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-6 h-6 text-[var(--danger)] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-base font-bold text-[var(--danger)]">Off route</p>
              <p className="text-sm text-[var(--fg)] mt-0.5">
                You are {formatDistance(offRouteMeters, units)} from the walking path.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRecalculateRoute}
            className="w-full min-h-[48px] px-4 rounded-xl bg-[var(--danger)] text-[#090C10] font-bold text-base hover:opacity-90 active:scale-[0.98] transition-all"
          >
            Recalculate Route
          </button>
        </div>
      )}

      {/* Arrived Card */}
      {hasArrived && activeRoute && (
        <section
          aria-live="assertive"
          className="p-5 rounded-2xl bg-[var(--surface-elevated)] border-2 border-[var(--success)] space-y-4"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-14 h-14 rounded-2xl bg-[var(--success)]/15 flex items-center justify-center shrink-0">
              <Flag className="w-8 h-8 text-[var(--success)]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-2xl font-bold text-[var(--fg)] leading-tight">You have arrived</h2>
              <p className="text-base text-[var(--fg-muted)] truncate">{activeRoute.destination.name}</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={onWhereAmI}
              className="min-h-[52px] px-4 rounded-xl bg-[var(--surface)] border-2 border-[var(--border-strong)] text-[var(--fg)] font-bold text-sm hover:bg-[var(--surface-hover)] active:scale-[0.98] transition-all"
            >
              Describe Area
            </button>
            <button
              type="button"
              onClick={onStopNavigation}
              className="min-h-[52px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] font-bold text-sm hover:bg-[var(--accent-hover)] active:scale-[0.98] transition-all"
            >
              Done
            </button>
          </div>
        </section>
      )}

      {/* Active Turn-by-Turn Navigation View */}
      {activeRoute && currentStep && !hasArrived && (
        <section aria-label="Active turn-by-turn navigation" className="space-y-4">
          {/* Primary Next-Turn Card with Integrated Precision Compass */}
          <div className="p-5 rounded-2xl bg-[var(--surface-elevated)] border-2 border-[var(--accent)] space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center shrink-0">
                    <ManeuverIcon maneuver={currentStep.maneuver} className="w-7 h-7 stroke-[2.5]" />
                  </div>
                  <div className="font-mono-num text-3xl font-bold text-[var(--accent)] leading-none">
                    {formatDistance(distToTurn, units)}
                  </div>
                </div>
                <p className="text-xl font-bold text-[var(--fg)] leading-snug">
                  {currentStep.instruction}
                </p>
              </div>

              <CompassDial
                headingDegrees={gps.headingDegrees}
                targetBearingDegrees={targetBearing}
                distanceLabel={formatDistance(distToTurn, units)}
                onTapDial={onPingCompass}
              />
            </div>

            {/* Route Progress Bar */}
            <div className="space-y-1.5 pt-2 border-t border-[var(--border)]">
              <div className="flex items-center justify-between gap-2 text-xs text-[var(--fg-muted)]">
                <span className="truncate font-bold text-[var(--fg)]">
                  To: {activeRoute.destination.name}
                </span>
                <span className="font-mono-num whitespace-nowrap">
                  Step {currentStepIndex + 1}/{activeRoute.steps.length}
                </span>
              </div>
              <div
                className="h-2 w-full rounded-full bg-[var(--surface)] overflow-hidden"
                role="progressbar"
                aria-valuenow={progressPct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Route progress"
              >
                <div
                  className="h-full bg-[var(--accent)] rounded-full transition-all duration-300"
                  style={{ width: `${Math.min(100, progressPct)}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--fg-muted)] tabular-nums">
                <span>{clockCue || 'Orienting…'}</span>
                <span className="font-mono-num whitespace-nowrap">
                  {formatDistance(distToDest, units)} · {formatDuration(activeRoute.totalDurationSeconds)}
                </span>
              </div>
            </div>
          </div>

          {/* Primary Voice & Step Controls (54px Accessible Targets) */}
          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => onStepChange(Math.max(0, currentStepIndex - 1))}
              disabled={currentStepIndex === 0}
              aria-label="Previous step"
              className="min-h-[54px] px-3 rounded-xl bg-[var(--surface-elevated)] border-2 border-[var(--border)] text-[var(--fg)] font-bold text-sm flex items-center justify-center gap-1 disabled:opacity-35 hover:border-[var(--border-strong)] active:scale-[0.98] transition-all"
            >
              <ChevronLeft className="w-5 h-5" aria-hidden="true" />
              Prev
            </button>

            <button
              type="button"
              onClick={onRepeatInstruction}
              aria-label="Speak current instruction again"
              className="min-h-[54px] px-3 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] font-bold text-sm flex items-center justify-center gap-1.5 hover:bg-[var(--accent-hover)] active:scale-[0.98] transition-all"
            >
              <Volume2 className="w-5 h-5" aria-hidden="true" />
              Repeat
            </button>

            <button
              type="button"
              onClick={() =>
                onStepChange(Math.min(activeRoute.steps.length - 1, currentStepIndex + 1))
              }
              disabled={currentStepIndex >= activeRoute.steps.length - 1}
              aria-label="Next step"
              className="min-h-[54px] px-3 rounded-xl bg-[var(--surface-elevated)] border-2 border-[var(--border)] text-[var(--fg)] font-bold text-sm flex items-center justify-center gap-1 disabled:opacity-35 hover:border-[var(--border-strong)] active:scale-[0.98] transition-all"
            >
              Next
              <ChevronRight className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          {/* Spatial Audio Beacon + Simulation + Stop Controls */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onToggleBeacon}
              aria-pressed={audioBeacon}
              className={`min-h-[48px] px-2.5 rounded-xl border-2 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all whitespace-nowrap ${
                audioBeacon
                  ? 'bg-[var(--success)] text-[#090C10] border-[var(--success)]'
                  : 'bg-[var(--surface)] text-[var(--fg)] border-[var(--border)] hover:border-[var(--border-strong)]'
              }`}
            >
              <Radio className="w-4 h-4 shrink-0" aria-hidden="true" />
              Beacon
            </button>

            <button
              type="button"
              onClick={onToggleSimulation}
              aria-pressed={simulating}
              className={`min-h-[48px] px-2.5 rounded-xl border-2 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all whitespace-nowrap ${
                simulating
                  ? 'bg-[var(--info)] text-[#090C10] border-[var(--info)]'
                  : 'bg-[var(--surface)] text-[var(--fg)] border-[var(--border)] hover:border-[var(--border-strong)]'
              }`}
            >
              {simulating ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
                  Stop Sim
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
                  Simulate
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onStopNavigation}
              className="min-h-[48px] px-2.5 rounded-xl bg-[var(--danger-bg)] border-2 border-[var(--danger)] text-[var(--danger)] font-bold text-xs flex items-center justify-center gap-1.5 hover:opacity-90 active:scale-[0.98] transition-all whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              End Walk
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              onClick={onSaveCurrentDestination}
              className="min-h-[44px] px-3.5 rounded-xl text-sm font-bold text-[var(--fg)] bg-[var(--surface)] border border-[var(--border)] inline-flex items-center gap-2 hover:bg-[var(--surface-hover)] transition-colors"
            >
              <Bookmark className="w-4 h-4" aria-hidden="true" />
              Save Destination
            </button>

            {gps.position && (
              <button
                type="button"
                onClick={() =>
                  void openMapsNavigation(activeRoute.destination.location, gps.position)
                }
                className="min-h-[44px] px-3.5 rounded-xl text-sm font-bold bg-[var(--accent)] text-[var(--accent-fg)] inline-flex items-center gap-1.5 hover:bg-[var(--accent-hover)] active:scale-[0.98] transition-all"
              >
                Start in Google Maps
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Expandable Full Step List */}
          <div className="border-t border-[var(--border)] pt-3">
            <button
              type="button"
              onClick={() => setShowAllSteps((v) => !v)}
              aria-expanded={showAllSteps}
              className="w-full min-h-[48px] flex items-center justify-between text-base font-bold text-[var(--fg)]"
            >
              <span>Walking steps ({activeRoute.steps.length})</span>
              {showAllSteps ? (
                <ChevronUp className="w-5 h-5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-5 h-5" aria-hidden="true" />
              )}
            </button>

            {showAllSteps && (
              <ol className="mt-2 space-y-2">
                {activeRoute.steps.map((step, i) => {
                  const isActive = i === currentStepIndex;
                  return (
                    <li key={i}>
                      <button
                        type="button"
                        onClick={() => onStepChange(i)}
                        aria-current={isActive ? 'step' : undefined}
                        className={`w-full text-left p-3.5 rounded-xl border-2 flex items-start gap-3 transition-colors ${
                          isActive
                            ? 'bg-[var(--surface-elevated)] border-[var(--accent)]'
                            : 'bg-[var(--surface)] border-[var(--border)] hover:bg-[var(--surface-hover)]'
                        }`}
                      >
                        <ManeuverIcon
                          maneuver={step.maneuver}
                          className={`w-5 h-5 shrink-0 mt-0.5 ${
                            isActive ? 'text-[var(--accent)]' : 'text-[var(--fg-muted)]'
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-[var(--fg)] leading-snug">
                            {step.instruction}
                          </div>
                          <div className="mt-0.5 text-xs font-mono-num text-[var(--fg-muted)]">
                            {formatDistance(step.distanceMeters, units)} ·{' '}
                            {formatDuration(step.durationSeconds)}
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </section>
      )}

      {/* Idle / Ready-to-Navigate View */}
      {!activeRoute && (
        <div className="space-y-5">
          {/* Precision Orientation Hero Card */}
          <div className="p-5 rounded-2xl bg-[var(--surface-elevated)] border-2 border-[var(--border)] flex items-center justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-1.5">
              <h1 className="text-2xl font-bold text-[var(--fg)] leading-tight">
                Ready to guide
              </h1>
              <p className="text-sm text-[var(--fg-muted)] leading-relaxed">
                {gps.source === 'gps'
                  ? 'Live GPS active. Search a destination or tap Where Am I.'
                  : 'Tap Start GPS or search any destination to begin walking.'}
              </p>
              <div className="pt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono-num text-[var(--accent)]">
                <span>
                  {gps.headingDegrees !== null
                    ? `${cardinalDirection(gps.headingDegrees)} ${Math.round(gps.headingDegrees)}°`
                    : 'Heading pending'}
                </span>
                {gps.accuracyMeters !== null && (
                  <>
                    <span className="text-[var(--border-strong)]" aria-hidden="true">·</span>
                    <span>±{Math.round(gps.accuracyMeters)}m</span>
                  </>
                )}
              </div>
            </div>

            <CompassDial
              headingDegrees={gps.headingDegrees}
              targetBearingDegrees={null}
              onTapDial={onPingCompass}
            />
          </div>

          <DestinationSearch
            origin={gps.position}
            savedPlaces={savedPlaces}
            units={units}
            onSelectDestination={onSelectDestination}
          />

          {activeDestination && !routeError && (
            <div className="p-4 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border)] text-sm text-[var(--fg-muted)]">
              Calculating walking route to <strong className="text-[var(--fg)]">{activeDestination.name}</strong>…
            </div>
          )}

          {routeError && (
            <div
              role="alert"
              className="p-4 rounded-xl bg-[var(--danger-bg)] border-2 border-[var(--danger)] text-sm text-[var(--danger)]"
            >
              {routeError}
            </div>
          )}

          {/* Core One-Tap Accessible Actions */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={onWhereAmI}
              className="min-h-[60px] px-4 rounded-2xl bg-[var(--accent)] text-[var(--accent-fg)] font-bold text-base flex items-center justify-center gap-2 hover:bg-[var(--accent-hover)] active:scale-[0.98] transition-all"
            >
              <LocateFixed className="w-5 h-5 shrink-0" aria-hidden="true" />
              Where Am I?
            </button>

            <button
              type="button"
              onClick={onToggleGpsTracking}
              aria-pressed={gps.tracking}
              className="min-h-[60px] px-4 rounded-2xl bg-[var(--surface-elevated)] border-2 border-[var(--border-strong)] text-[var(--fg)] font-bold text-base flex items-center justify-center gap-2 hover:bg-[var(--surface-hover)] active:scale-[0.98] transition-all"
            >
              <Navigation className="w-5 h-5 shrink-0" aria-hidden="true" />
              {gps.tracking ? 'Pause GPS' : 'Start GPS'}
            </button>
          </div>

          {/* Saved Destinations Quick Tap */}
          {savedPlaces.length > 0 && (
            <section aria-label="Quick saved destinations" className="space-y-2.5 pt-1">
              <h2 className="text-sm font-bold text-[var(--fg-muted)]">Saved destinations</h2>
              <div className="grid grid-cols-1 gap-2">
                {savedPlaces.slice(0, 4).map((saved) => {
                  const dist = gps.position
                    ? formatDistance(haversineMeters(gps.position, saved.location), units)
                    : null;
                  return (
                    <button
                      key={saved.id}
                      type="button"
                      onClick={() => onSelectSavedPlace(saved)}
                      className="w-full min-h-[56px] px-4 py-3 rounded-xl bg-[var(--surface)] border-2 border-[var(--border)] hover:border-[var(--accent)] active:scale-[0.99] flex items-center justify-between gap-3 text-left transition-all"
                    >
                      <div className="min-w-0">
                        <div className="text-base font-bold text-[var(--fg)] truncate">
                          {saved.label}
                        </div>
                        <div className="text-xs text-[var(--fg-muted)] truncate">{saved.name}</div>
                      </div>
                      {dist && (
                        <span className="font-mono-num text-sm font-bold text-[var(--accent)] shrink-0">
                          {dist}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Compact GPS Coordinates & Safety Footer */}
          <div className="pt-2 border-t border-[var(--border)] space-y-2.5 text-xs text-[var(--fg-muted)]">
            {gps.position && (
              <p>
                {gps.source === 'gps'
                  ? `Device GPS${
                      gps.accuracyMeters
                        ? `, accurate to about ${Math.round(gps.accuracyMeters)} meters`
                        : ''
                    }`
                  : 'Waiting for a GPS fix. The compass needs your real position.'}
              </p>
            )}
            {gps.error && (
              <div className="p-3 rounded-xl bg-[var(--danger-bg)] border border-[var(--danger)] space-y-2" role="alert">
                <p className="text-sm text-[var(--danger)]">{gps.error}</p>
                <button
                  type="button"
                  onClick={onRequestGps}
                  className="min-h-[44px] px-3.5 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] font-bold text-xs inline-flex items-center gap-1.5"
                >
                  <LocateFixed className="w-4 h-4" aria-hidden="true" />
                  Locate Me Now
                </button>
              </div>
            )}
            {!gps.error && gps.source === 'fallback' && (
              <button
                type="button"
                onClick={onRequestGps}
                className="min-h-[44px] px-3.5 rounded-lg bg-[var(--surface-elevated)] border border-[var(--border-strong)] text-[var(--fg)] font-bold text-xs inline-flex items-center gap-1.5 hover:border-[var(--accent)]"
              >
                <LocateFixed className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                Find My Real Location
              </button>
            )}
            <p className="leading-relaxed">
              The compass and the distance come from the phone's own GPS. The turn-by-turn comes from Google Maps, when you tap Start in Google Maps. Always walk with your white cane, guide dog, and real-world awareness.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
