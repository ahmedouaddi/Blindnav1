import { useEffect, useMemo, useRef } from 'react';
import {
  Map as GoogleMap,
  AdvancedMarker,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Crosshair, Navigation } from 'lucide-react';
import type {
  ActiveRoute,
  DestinationPlace,
  DistanceUnit,
  GpsState,
  LatLngPoint,
  NavStep,
} from '../types';
import {
  bearingDegrees,
  cardinalDirection,
  formatDistance,
  formatDuration,
  haversineMeters,
  normalizeManeuverLabel,
  stripHtml,
} from '../utils/geo';
import { checkAndNotifyQuotaError } from '../services/placesService';

interface BlindNavMapProps {
  gps: GpsState;
  activeDestination: DestinationPlace | null;
  activeRoute: ActiveRoute | null;
  currentStepIndex: number;
  explorePlaces: DestinationPlace[];
  units: DistanceUnit;
  recalcCounter: number;
  onRouteComputed: (route: ActiveRoute | null, error: string | null) => void;
  onSelectExplorePlace: (place: DestinationPlace) => void;
  onRequestGps: () => void;
}

function toLatLngLiteral(pt: unknown): LatLngPoint | null {
  if (!pt || typeof pt !== 'object') return null;
  const obj = pt as { lat?: unknown; lng?: unknown };
  const lat = typeof obj.lat === 'function' ? (obj.lat as () => number)() : Number(obj.lat);
  const lng = typeof obj.lng === 'function' ? (obj.lng as () => number)() : Number(obj.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

export function BlindNavMap({
  gps,
  activeDestination,
  activeRoute,
  currentStepIndex,
  explorePlaces,
  units,
  recalcCounter,
  onRouteComputed,
  onSelectExplorePlace,
  onRequestGps,
}: BlindNavMapProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const coreLib = useMapsLibrary('core');

  const routePolylinesRef = useRef<google.maps.Polyline[]>([]);
  const stepHighlightRef = useRef<google.maps.Polyline | null>(null);
  const accuracyCircleRef = useRef<google.maps.Circle | null>(null);

  const lastFetchedKeyRef = useRef<string>('');
  const inFlightRef = useRef<{ key: string; promise: Promise<void> } | null>(null);
  const hasCenteredOnRealGpsRef = useRef(false);

  const onRouteComputedRef = useRef(onRouteComputed);
  onRouteComputedRef.current = onRouteComputed;

  const userPosRef = useRef(gps.position);
  userPosRef.current = gps.position;
  const destRef = useRef(activeDestination);
  destRef.current = activeDestination;

  const clearRoutePolylines = () => {
    for (const pl of routePolylinesRef.current) {
      pl.setMap(null);
    }
    routePolylinesRef.current = [];
    if (stepHighlightRef.current) {
      stepHighlightRef.current.setMap(null);
      stepHighlightRef.current = null;
    }
  };

  // Center map once a REAL device GPS position arrives (never lock onto the fallback center)
  useEffect(() => {
    if (!map || !gps.position) return;
    if (gps.source === 'gps' && !hasCenteredOnRealGpsRef.current) {
      hasCenteredOnRealGpsRef.current = true;
      map.panTo(gps.position);
      map.setZoom(16);
    }
  }, [map, gps.position, gps.source]);

  // Draw GPS accuracy ring imperatively via useRef
  useEffect(() => {
    if (!map || !gps.position) return;
    const radius = gps.accuracyMeters && gps.accuracyMeters > 0 ? Math.min(gps.accuracyMeters, 200) : 15;
    if (!accuracyCircleRef.current) {
      accuracyCircleRef.current = new google.maps.Circle({
        map,
        center: gps.position,
        radius,
        strokeColor: '#339AF0',
        strokeOpacity: 0.7,
        strokeWeight: 2,
        fillColor: '#339AF0',
        fillOpacity: 0.14,
        clickable: false,
        zIndex: 1,
      });
    } else {
      accuracyCircleRef.current.setCenter(gps.position);
      accuracyCircleRef.current.setRadius(radius);
    }
  }, [map, gps.position, gps.accuracyMeters]);

  // Clean up circle on unmount
  useEffect(() => {
    return () => {
      if (accuracyCircleRef.current) {
        accuracyCircleRef.current.setMap(null);
        accuracyCircleRef.current = null;
      }
      clearRoutePolylines();
    };
  }, []);

  // Primitive route request key — only recompute when destination changes or user triggers recalculate!
  const routeKey = useMemo(() => {
    if (!activeDestination) return '';
    return `${activeDestination.placeId}::${recalcCounter}`;
  }, [activeDestination, recalcCounter]);

  useEffect(() => {
    if (!map || !routesLib || !coreLib) return;
    if (!routeKey) {
      clearRoutePolylines();
      lastFetchedKeyRef.current = '';
      onRouteComputedRef.current(null, null);
      return;
    }

    const origin = userPosRef.current;
    const destination = destRef.current;
    if (!origin || !destination) return;
    if (lastFetchedKeyRef.current === routeKey) return;

    let cancelled = false;

    const execute = async () => {
      try {
        const request: google.maps.routes.ComputeRoutesRequest = {
          origin,
          destination: destination.location,
          travelMode: 'WALKING',
          fields: ['path', 'legs', 'distanceMeters', 'durationMillis', 'viewport'],
        };

        const { routes } = await routesLib.Route.computeRoutes(request);
        if (cancelled) return;
        lastFetchedKeyRef.current = routeKey;

        const primary = routes?.[0];
        if (!primary) {
          clearRoutePolylines();
          onRouteComputedRef.current(null, 'No walking route found to this destination.');
          return;
        }

        const fullPath: LatLngPoint[] = (primary.path ?? [])
          .map(toLatLngLiteral)
          .filter((p): p is LatLngPoint => p !== null);

        const steps: NavStep[] = [];
        const rawSteps = primary.legs?.[0]?.steps ?? [];
        rawSteps.forEach((st, idx) => {
          const startLoc = toLatLngLiteral(st.startLocation) ?? origin;
          const endLoc = toLatLngLiteral(st.endLocation) ?? destination.location;
          const rawPath = (st.path ?? []).map(toLatLngLiteral).filter((p): p is LatLngPoint => p !== null);
          const dist = typeof st.distanceMeters === 'number' ? st.distanceMeters : Math.round(haversineMeters(startLoc, endLoc));
          const durSec = typeof st.staticDurationMillis === 'number' ? Math.round(st.staticDurationMillis / 1000) : Math.max(10, Math.round(dist / 1.25));
          const maneuver = typeof st.maneuver === 'string' && st.maneuver ? st.maneuver : 'STRAIGHT';
          const rawInst = typeof st.instructions === 'string' ? stripHtml(st.instructions) : '';
          const instruction = rawInst || normalizeManeuverLabel(maneuver);

          steps.push({
            index: idx,
            instruction,
            maneuver,
            distanceMeters: dist,
            durationSeconds: durSec,
            startLocation: startLoc,
            endLocation: endLoc,
            path: rawPath.length > 0 ? rawPath : [startLoc, endLoc],
          });
        });

        // Guarantee at least one step if the destination is very close
        if (steps.length === 0) {
          const dist = Math.round(haversineMeters(origin, destination.location));
          steps.push({
            index: 0,
            instruction: `Walk toward ${destination.name}`,
            maneuver: 'STRAIGHT',
            distanceMeters: dist,
            durationSeconds: Math.max(15, Math.round(dist / 1.25)),
            startLocation: origin,
            endLocation: destination.location,
            path: fullPath.length > 1 ? fullPath : [origin, destination.location],
          });
        }

        clearRoutePolylines();

        // High-contrast route casing + main line
        if (fullPath.length > 1) {
          const casing = new google.maps.Polyline({
            path: fullPath,
            strokeColor: '#090C10',
            strokeOpacity: 0.9,
            strokeWeight: 10,
            zIndex: 2,
          });
          casing.setMap(map);
          routePolylinesRef.current.push(casing);

          const mainLine = new google.maps.Polyline({
            path: fullPath,
            strokeColor: '#339AF0',
            strokeOpacity: 0.95,
            strokeWeight: 6,
            zIndex: 3,
          });
          mainLine.setMap(map);
          routePolylinesRef.current.push(mainLine);
        }

        const totalDistanceMeters =
          typeof primary.distanceMeters === 'number'
            ? primary.distanceMeters
            : steps.reduce((sum, s) => sum + s.distanceMeters, 0);
        const totalDurationSeconds =
          typeof primary.durationMillis === 'number'
            ? Math.round(primary.durationMillis / 1000)
            : steps.reduce((sum, s) => sum + s.durationSeconds, 0);

        onRouteComputedRef.current(
          {
            destination,
            steps,
            fullPath,
            totalDistanceMeters,
            totalDurationSeconds,
            computedAt: Date.now(),
          },
          null
        );

        // Fit map cleanly to full walking route
        const bounds = new coreLib.LatLngBounds();
        bounds.extend(origin);
        bounds.extend(destination.location);
        for (const p of fullPath) bounds.extend(p);
        map.fitBounds(bounds, { top: 80, right: 44, bottom: 72, left: 44 });
      } catch (err) {
        if (cancelled) return;
        lastFetchedKeyRef.current = routeKey;
        clearRoutePolylines();
        const quota = checkAndNotifyQuotaError(err);
        onRouteComputedRef.current(
          null,
          quota
            ? 'Google Maps Platform quota reached for walking directions.'
            : 'Unable to calculate walking route right now.'
        );
      }
    };

    if (inFlightRef.current?.key === routeKey) return;
    const p = execute();
    inFlightRef.current = { key: routeKey, promise: p };
    p.finally(() => {
      if (inFlightRef.current?.key === routeKey) {
        inFlightRef.current = null;
      }
    });

    return () => {
      cancelled = true;
    };
  }, [map, routesLib, coreLib, routeKey]);

  // Highlight active current step in vivid Solar Yellow (#FFD43B) for low-vision clarity
  useEffect(() => {
    if (!map) return;
    if (stepHighlightRef.current) {
      stepHighlightRef.current.setMap(null);
      stepHighlightRef.current = null;
    }
    const step = activeRoute?.steps?.[currentStepIndex];
    if (!step || step.path.length < 2) return;

    stepHighlightRef.current = new google.maps.Polyline({
      path: step.path,
      strokeColor: '#FFD43B',
      strokeOpacity: 1,
      strokeWeight: 7,
      zIndex: 5,
    });
    stepHighlightRef.current.setMap(map);
  }, [map, activeRoute, currentStepIndex]);

  const handleRecenter = () => {
    if (gps.source !== 'gps') {
      onRequestGps();
    }
    if (!map || !gps.position) return;
    map.panTo(gps.position);
    map.setZoom(activeRoute ? 17 : 16);
  };

  const remainingDistanceMeters = useMemo(() => {
    if (!activeRoute || !gps.position) return null;
    return haversineMeters(gps.position, activeRoute.destination.location);
  }, [activeRoute, gps.position]);

  const headingLabel = useMemo(() => {
    if (gps.headingDegrees !== null && Number.isFinite(gps.headingDegrees)) {
      return `${cardinalDirection(gps.headingDegrees)} (${Math.round(gps.headingDegrees)}°)`;
    }
    if (activeRoute && gps.position) {
      const nextStep = activeRoute.steps[currentStepIndex];
      if (nextStep) {
        const b = bearingDegrees(gps.position, nextStep.endLocation);
        return `Target ${cardinalDirection(b)}`;
      }
    }
    return 'Heading pending';
  }, [gps.headingDegrees, activeRoute, gps.position, currentStepIndex]);

  return (
    <div className="relative w-full h-full min-h-[380px] bg-[#0F172A]">
      <GoogleMap
        defaultCenter={gps.position ?? { lat: 37.7749, lng: -122.4194 }}
        defaultZoom={16}
        mapId="DEMO_MAP_ID"
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        gestureHandling="greedy"
        mapTypeControl={false}
        streetViewControl={false}
        fullscreenControl={false}
        zoomControl={true}
        className="w-full h-full"
      >
        {/* Live GPS User Marker with directional arrow */}
        {gps.position && (
          <AdvancedMarker
            position={gps.position}
            title={`Your position (${gps.source === 'simulated' ? 'Simulated walk' : 'GPS'})`}
            zIndex={50}
          >
            <div className="relative w-10 h-10 flex items-center justify-center">
              <div
                className="w-9 h-9 rounded-full bg-[#0B49A8] border-3 border-white shadow-lg flex items-center justify-center"
                style={{
                  transform:
                    gps.headingDegrees !== null ? `rotate(${gps.headingDegrees}deg)` : undefined,
                }}
              >
                <Navigation className="w-5 h-5 text-white fill-white" aria-hidden="true" />
              </div>
            </div>
          </AdvancedMarker>
        )}

        {/* Active Destination Marker */}
        {activeDestination && (
          <AdvancedMarker
            position={activeDestination.location}
            title={`Destination: ${activeDestination.name}`}
            zIndex={40}
          >
            <div className="w-10 h-10 rounded-full bg-[#FFD43B] text-[#090C10] border-3 border-[#090C10] shadow-lg flex items-center justify-center font-bold text-sm">
              D
            </div>
          </AdvancedMarker>
        )}

        {/* Nearby Explorer Place Markers */}
        {explorePlaces.map((place, idx) => {
          if (activeDestination && place.placeId === activeDestination.placeId) return null;
          return (
            <AdvancedMarker
              key={place.placeId}
              position={place.location}
              title={place.name}
              zIndex={20}
              onClick={() => onSelectExplorePlace(place)}
            >
              <div className="w-7 h-7 rounded-full bg-[#121720] text-white border-2 border-[#FFD43B] shadow-md flex items-center justify-center text-xs font-bold tabular-nums cursor-pointer hover:scale-110 transition-transform">
                {idx + 1}
              </div>
            </AdvancedMarker>
          );
        })}
      </GoogleMap>

      {/* High-Contrast Top-Left GPS & Orientation Status Strip */}
      <div
        className="pointer-events-none absolute top-3 left-3 right-3 flex flex-wrap items-start justify-between gap-2 z-10"
        aria-live="off"
      >
        <div className="pointer-events-auto bg-[#090C10]/92 text-white border-2 border-[#53647E] rounded-xl px-3.5 py-2 shadow-lg flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium">
          <span className="font-mono-num text-[#FFD43B]">
            {gps.source === 'simulated'
              ? 'Simulated GPS'
              : gps.source === 'gps'
                ? 'Live GPS'
                : gps.error
                  ? 'No GPS — Default View'
                  : gps.tracking
                    ? 'Finding GPS…'
                    : 'GPS Paused'}
          </span>
          {gps.accuracyMeters !== null && gps.source === 'gps' && (
            <>
              <span className="text-[#53647E]" aria-hidden="true">·</span>
              <span className="font-mono-num">±{Math.round(gps.accuracyMeters)}m</span>
            </>
          )}
          <span className="text-[#53647E]" aria-hidden="true">·</span>
          <span>{headingLabel}</span>
          {activeRoute && remainingDistanceMeters !== null && (
            <>
              <span className="text-[#53647E]" aria-hidden="true">·</span>
              <span className="font-mono-num text-[#69DB7C]">
                {formatDistance(activeRoute.totalDistanceMeters, units)} ·{' '}
                {formatDuration(activeRoute.totalDurationSeconds)}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Bottom-Right Large Accessible Recenter Control */}
      <div className="absolute bottom-6 right-3 z-10">
        <button
          type="button"
          onClick={handleRecenter}
          aria-label="Center map on my GPS location"
          className="min-h-[48px] px-4 bg-[#090C10]/95 text-white border-2 border-[#FFD43B] rounded-xl shadow-lg font-bold text-sm inline-flex items-center gap-2 hover:bg-[#1A212E] active:scale-[0.97] transition-all whitespace-nowrap"
        >
          <Crosshair className="w-5 h-5 text-[#FFD43B]" aria-hidden="true" />
          My Location
        </button>
      </div>
    </div>
  );
}
