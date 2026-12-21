/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { APIProvider, useMapsLibrary } from '@vis.gl/react-google-maps';
import { useRegisterSW } from 'virtual:pwa-register/react';
import {
  Bookmark,
  Compass,
  Map as MapIcon,
  MessageSquare,
  Mic,
  MicOff,
  Navigation,
} from 'lucide-react';
import type {
  AccessibilitySettings,
  ActiveRoute,
  AppTab,
  AssistMessage,
  DestinationPlace,
  ExploreCategoryKey,
  GpsState,
  LatLngPoint,
  SavedPlace,
} from './types';
import {
  bearingDegrees,
  cardinalDirection,
  distanceToPolylineMeters,
  formatSpokenDistance,
  haversineMeters,
  relativeDirectionPhrase,
} from './utils/geo';
import {
  createSpeechRecognition,
  speakText,
  stopSpeaking,
  triggerHaptic,
  type SpeechRecognitionLike,
} from './utils/speech';
import {
  maneuverToPan,
  playSound,
  type SoundEffect,
} from './utils/soundEngine';
import {
  EXPLORE_CATEGORIES,
  fetchDestinationById,
  searchDestinationByQuery,
  searchNearbyCategory,
} from './services/placesService';
import { BlindNavMap } from './components/BlindNavMap';
import { Wayfinder } from './components/Wayfinder';
import { buildDirectRoute, openMapsNavigation, openMapsSearch } from './services/mapsHandoff';
import { localOrientationAnswer } from './services/orientation';
import { NavigatePanel } from './components/NavigatePanel';
import { ExplorePanel } from './components/ExplorePanel';
import { PlacesSettingsPanel } from './components/PlacesSettingsPanel';
import { AssistPanel } from './components/AssistPanel';
import { AppUpdateBanner, OfflineIndicator } from './components/PWAControls';

const SAVED_PLACES_KEY = 'blind_nav_saved_places_v1';
const SETTINGS_KEY = 'blind_nav_settings_v1';
const FALLBACK_CENTER: LatLngPoint = { lat: 37.7749, lng: -122.4194 };

const DEFAULT_SETTINGS: AccessibilitySettings = {
  theme: 'dark',
  units: 'metric',
  autoSpeak: true,
  speechRate: 1.0,
  verbosity: 'detailed',
  audioChimes: true,
  audioBeacon: false,
  uiSounds: true,
  soundVolume: 0.8,
  haptics: true,
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) };
  } catch {
    return fallback;
  }
}

function loadSavedPlaces(): SavedPlace[] {
  try {
    const raw = window.localStorage.getItem(SAVED_PLACES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

interface WorkspaceProps {
  apiKeyAvailable: boolean;
  placesLib: google.maps.PlacesLibrary | null;
  pwaNeedRefresh: boolean;
  pwaOfflineReady: boolean;
  pwaCheckingUpdate: boolean;
  pwaUpdateStatus: string | null;
  onCheckForUpdates: () => void;
  onApplyUpdate: () => void;
  onDismissUpdate: () => void;
}

function BlindNavWorkspace({
  apiKeyAvailable,
  placesLib,
  pwaNeedRefresh,
  pwaOfflineReady,
  pwaCheckingUpdate,
  pwaUpdateStatus,
  onCheckForUpdates,
  onApplyUpdate,
  onDismissUpdate,
}: WorkspaceProps) {
  const [settings, setSettings] = useState<AccessibilitySettings>(() =>
    loadJson(SETTINGS_KEY, DEFAULT_SETTINGS)
  );
  const [activeTab, setActiveTab] = useState<AppTab>('navigate');
  const [mobileShowMap, setMobileShowMap] = useState(false);

  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const [gps, setGps] = useState<GpsState>({
    position: FALLBACK_CENTER,
    accuracyMeters: null,
    headingDegrees: null,
    speedMps: null,
    timestamp: null,
    source: 'fallback',
    tracking: true,
    error: null,
  });

  const [activeDestination, setActiveDestination] = useState<DestinationPlace | null>(null);
  const [activeRoute, setActiveRoute] = useState<ActiveRoute | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [offRouteMeters, setOffRouteMeters] = useState<number | null>(null);
  const [hasArrived, setHasArrived] = useState(false);
  const [recalcCounter, setRecalcCounter] = useState(0);
  const [simulating, setSimulating] = useState(false);

  const [exploreCategory, setExploreCategory] = useState<ExploreCategoryKey | null>(null);
  const [explorePlaces, setExplorePlaces] = useState<DestinationPlace[]>([]);
  const [exploreLoading, setExploreLoading] = useState(false);
  const [exploreError, setExploreError] = useState<string | null>(null);

  const [savedPlaces, setSavedPlaces] = useState<SavedPlace[]>(() => loadSavedPlaces());

  const [assistMessages, setAssistMessages] = useState<AssistMessage[]>([]);
  const [assistLoading, setAssistLoading] = useState(false);

  const [listening, setListening] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const announcedSoonRef = useRef<Set<number>>(new Set());
  const announcedNowRef = useRef<Set<number>>(new Set());
  const lastOffRouteAlertRef = useRef<number>(0);
  const simProgressRef = useRef<number>(0);
  const gpsLockedOnceRef = useRef(false);

  // Refs for beacon loop without resetting interval on every coordinate jitter
  const beaconStateRef = useRef({ activeRoute, currentStepIndex, gps, hasArrived, settings });
  beaconStateRef.current = { activeRoute, currentStepIndex, gps, hasArrived, settings };

  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage errors
    }
  }, [settings]);

  const updateSettings = useCallback((patch: Partial<AccessibilitySettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const playCue = useCallback(
    (effect: SoundEffect, extra?: { pan?: number; relativeAngleDeg?: number; forceUi?: boolean }) => {
      const isUi = effect === 'tap' || effect === 'toggleOn' || effect === 'toggleOff';
      const enabled = isUi ? settings.uiSounds || extra?.forceUi : settings.audioChimes;
      playSound(effect, {
        enabled,
        volume: settings.soundVolume,
        pan: extra?.pan,
        relativeAngleDeg: extra?.relativeAngleDeg,
      });
    },
    [settings.audioChimes, settings.soundVolume, settings.uiSounds]
  );

  const announce = useCallback(
    (
      message: string,
      options: {
        speak?: boolean;
        sound?: SoundEffect;
        pan?: number;
        haptic?: number | number[];
      } = {}
    ) => {
      setLiveAnnouncement(message);
      if (options.sound) {
        playCue(options.sound, { pan: options.pan });
      }
      if (options.haptic) {
        triggerHaptic(options.haptic, settings.haptics);
      }
      if (options.speak !== false && settings.autoSpeak) {
        speakText(message, { rate: settings.speechRate });
      }
    },
    [playCue, settings.autoSpeak, settings.haptics, settings.speechRate]
  );

  const switchTab = useCallback(
    (tab: AppTab, showMap = false) => {
      playCue('tap');
      setActiveTab(tab);
      setMobileShowMap(showMap);
    },
    [playCue]
  );

  const speakStepInstruction = useCallback(
    (route: ActiveRoute, stepIdx: number, distanceOverride?: number) => {
      const step = route.steps[stepIdx];
      if (!step) return;
      const dist = distanceOverride ?? step.distanceMeters;
      const distPhrase = formatSpokenDistance(dist, settings.units);
      const pan = maneuverToPan(step.maneuver);
      const soundEffect: SoundEffect =
        pan < -0.25 ? 'turnLeft' : pan > 0.25 ? 'turnRight' : 'straight';

      let msg = `${step.instruction}.`;
      if (dist > 8) {
        msg = `In ${distPhrase}, ${step.instruction}.`;
      }
      if (settings.verbosity === 'detailed' && gps.position) {
        const brg = bearingDegrees(gps.position, step.endLocation);
        const rel = relativeDirectionPhrase(gps.headingDegrees, brg);
        msg += ` Direction: ${rel}.`;
      }
      announce(msg, { speak: true, sound: soundEffect, pan, haptic: 60 });
    },
    [announce, gps.headingDegrees, gps.position, settings.units, settings.verbosity]
  );

  // Spatial Audio Beacon Loop (inspired by acoustic wayfinding beacons)
  useEffect(() => {
    if (!settings.audioBeacon || !activeRoute || hasArrived) return;

    const timer = window.setInterval(() => {
      const s = beaconStateRef.current;
      if (!s.activeRoute || s.hasArrived || !s.gps.position) return;
      const step = s.activeRoute.steps[s.currentStepIndex];
      const target = step ? step.endLocation : s.activeRoute.destination.location;
      const targetBrg = bearingDegrees(s.gps.position, target);
      const relAngle =
        s.gps.headingDegrees !== null
          ? ((targetBrg - s.gps.headingDegrees) % 360 + 360) % 360
          : 0;
      playSound('beacon', {
        enabled: true,
        volume: s.settings.soundVolume * 0.65,
        relativeAngleDeg: relAngle,
      });
    }, 2800);

    return () => window.clearInterval(timer);
  }, [settings.audioBeacon, activeRoute, hasArrived]);

  // Immediate GPS fix helper (tries high accuracy, falls back to standard accuracy for desktop/indoor browsers)
  const requestImmediateGps = useCallback(
    (panNotice = false) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setGps((prev) => ({
          ...prev,
          tracking: false,
          error: 'Location services are not supported in this browser.',
        }));
        return;
      }

      const handleSuccess = (pos: GeolocationPosition) => {
        if (!gpsLockedOnceRef.current) {
          gpsLockedOnceRef.current = true;
          playCue('gpsLock');
        }
        setGps((prev) => ({
          ...prev,
          position: { lat: pos.coords.latitude, lng: pos.coords.longitude },
          accuracyMeters: pos.coords.accuracy,
          headingDegrees:
            typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading)
              ? pos.coords.heading
              : prev.headingDegrees,
          speedMps: pos.coords.speed,
          timestamp: pos.timestamp,
          source: 'gps',
          tracking: true,
          error: null,
        }));
        if (panNotice) {
          announce('Centered on your live GPS location.', { speak: true, sound: 'gpsLock' });
        }
      };

      const handleError = (err: GeolocationPositionError, triedLowAccuracy: boolean) => {
        if (!triedLowAccuracy && err.code !== err.PERMISSION_DENIED) {
          navigator.geolocation.getCurrentPosition(
            handleSuccess,
            (err2) => handleError(err2, true),
            { enableHighAccuracy: false, maximumAge: 60000, timeout: 15000 }
          );
          return;
        }
        const msg =
          err.code === err.PERMISSION_DENIED
            ? 'Location permission is blocked. Allow location access in your browser bar (and try opening the app directly in a new tab if blocked in preview).'
            : 'Unable to lock onto your GPS signal right now. Try moving near a window or checking location settings.';
        setGps((prev) => ({
          ...prev,
          error: msg,
        }));
        if (panNotice) {
          announce(msg, { speak: true, sound: 'error' });
        }
      };

      setGps((prev) => ({ ...prev, tracking: true, error: null }));
      navigator.geolocation.getCurrentPosition(
        handleSuccess,
        (err) => handleError(err, false),
        { enableHighAccuracy: true, maximumAge: 10000, timeout: 8000 }
      );
    },
    [announce, playCue]
  );

  // Live GPS Tracking via watchPosition + immediate standard-accuracy fallback (paused during indoor simulation)
  useEffect(() => {
    if (!gps.tracking || simulating) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGps((prev) => ({
        ...prev,
        tracking: false,
        error: 'GPS is not supported in this browser. You can still search places and simulate walks.',
      }));
      return;
    }

    let usedFallbackWatch = false;
    let fallbackWatchId: number | null = null;

    const onSuccess = (pos: GeolocationPosition) => {
      if (!gpsLockedOnceRef.current) {
        gpsLockedOnceRef.current = true;
        playCue('gpsLock');
      }
      setGps((prev) => ({
        ...prev,
        position: { lat: pos.coords.latitude, lng: pos.coords.longitude },
        accuracyMeters: pos.coords.accuracy,
        headingDegrees:
          typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading)
            ? pos.coords.heading
            : prev.headingDegrees,
        speedMps: pos.coords.speed,
        timestamp: pos.timestamp,
        source: 'gps',
        error: null,
      }));
    };

    const onError = (err: GeolocationPositionError) => {
      if (err.code !== err.PERMISSION_DENIED && !usedFallbackWatch) {
        usedFallbackWatch = true;
        fallbackWatchId = navigator.geolocation.watchPosition(
          onSuccess,
          (err2) => {
            setGps((prev) => ({
              ...prev,
              error:
                err2.code === err2.PERMISSION_DENIED
                  ? 'Location permission is blocked. Allow location access in your browser bar to show your place.'
                  : 'Waiting for a stronger GPS signal.',
            }));
          },
          { enableHighAccuracy: false, maximumAge: 30000, timeout: 15000 }
        );
        return;
      }
      setGps((prev) => ({
        ...prev,
        error:
          err.code === err.PERMISSION_DENIED
            ? 'Location permission is blocked. Allow location access in your browser bar to show your place.'
            : 'Waiting for a stronger GPS signal.',
      }));
    };

    const watchId = navigator.geolocation.watchPosition(onSuccess, onError, {
      enableHighAccuracy: true,
      maximumAge: 3000,
      timeout: 8000,
    });

    return () => {
      navigator.geolocation.clearWatch(watchId);
      if (fallbackWatchId !== null) {
        navigator.geolocation.clearWatch(fallbackWatchId);
      }
    };
  }, [gps.tracking, playCue, simulating]);

  // Device compass heading listener
  useEffect(() => {
    if (simulating || typeof window === 'undefined') return;
    const handleOrientation = (event: DeviceOrientationEvent) => {
      const ev = event as DeviceOrientationEvent & { webkitCompassHeading?: number };
      let heading: number | null = null;
      if (typeof ev.webkitCompassHeading === 'number' && Number.isFinite(ev.webkitCompassHeading)) {
        heading = ev.webkitCompassHeading;
      } else if (typeof ev.alpha === 'number' && Number.isFinite(ev.alpha) && ev.absolute) {
        heading = (360 - ev.alpha) % 360;
      }
      if (heading !== null) {
        setGps((prev) => ({ ...prev, headingDegrees: heading }));
      }
    };
    window.addEventListener('deviceorientation', handleOrientation, true);
    return () => window.removeEventListener('deviceorientation', handleOrientation, true);
  }, [simulating]);

  // Simulated desktop walk along the real Google Maps polyline
  useEffect(() => {
    if (!simulating || !activeRoute || activeRoute.fullPath.length < 2) return;
    const path = activeRoute.fullPath;

    const timer = window.setInterval(() => {
      const idx = simProgressRef.current;
      if (idx >= path.length - 1) {
        setSimulating(false);
        return;
      }
      const nextIdx = Math.min(path.length - 1, idx + 1);
      const curr = path[idx];
      const next = path[nextIdx];
      const heading = bearingDegrees(curr, next);
      simProgressRef.current = nextIdx;

      setGps((prev) => ({
        ...prev,
        position: next,
        headingDegrees: heading,
        accuracyMeters: 5,
        source: 'simulated',
        timestamp: Date.now(),
        error: null,
      }));
    }, 1100);

    return () => window.clearInterval(timer);
  }, [simulating, activeRoute]);

  // Real-time step progression, stereo-panned turn announcements, arrival & off-route detection
  useEffect(() => {
    if (!activeRoute || !gps.position || hasArrived) return;
    if (gps.source === 'fallback') return;

    const distToDest = haversineMeters(gps.position, activeRoute.destination.location);
    if (distToDest <= 22) {
      setHasArrived(true);
      setSimulating(false);
      setOffRouteMeters(null);
      announce(`You have arrived at ${activeRoute.destination.name}.`, {
        speak: true,
        sound: 'arrived',
        haptic: [120, 80, 120, 80, 200],
      });
      return;
    }

    // A straight line to the destination is not a street route, so being "off"
    // it means nothing. Only a real routed path can be strayed from.
    if (activeRoute.steps.length > 1 && activeRoute.fullPath.length > 1) {
      const offDist = distanceToPolylineMeters(gps.position, activeRoute.fullPath);
      setOffRouteMeters(offDist);
      const now = Date.now();
      if (offDist > 35 && now - lastOffRouteAlertRef.current > 20000) {
        lastOffRouteAlertRef.current = now;
        announce(
          `Off route. You are ${formatSpokenDistance(offDist, settings.units)} from the path. Tap recalculate to update directions.`,
          { speak: true, sound: 'offRoute', haptic: [200, 100, 200, 100, 200] }
        );
      }
    }

    const step = activeRoute.steps[currentStepIndex];
    if (!step) return;

    const distToStepEnd = haversineMeters(gps.position, step.endLocation);
    const nextStep = activeRoute.steps[currentStepIndex + 1];

    if (distToStepEnd <= 20 && nextStep) {
      setCurrentStepIndex(currentStepIndex + 1);
      announcedSoonRef.current.add(currentStepIndex);
      announcedNowRef.current.add(currentStepIndex);
      speakStepInstruction(activeRoute, currentStepIndex + 1);
      return;
    }

    const nextPan = nextStep ? maneuverToPan(nextStep.maneuver) : 0;

    if (distToStepEnd <= 25 && !announcedNowRef.current.has(currentStepIndex)) {
      announcedNowRef.current.add(currentStepIndex);
      const upcoming = nextStep ? nextStep.instruction : `arrive at ${activeRoute.destination.name}`;
      announce(`Now: ${upcoming}.`, {
        speak: true,
        sound: 'turnNow',
        pan: nextPan,
        haptic: [120, 60, 120],
      });
    } else if (distToStepEnd <= 65 && distToStepEnd > 25 && !announcedSoonRef.current.has(currentStepIndex)) {
      announcedSoonRef.current.add(currentStepIndex);
      const upcoming = nextStep ? nextStep.instruction : `arrive at ${activeRoute.destination.name}`;
      announce(`In ${formatSpokenDistance(distToStepEnd, settings.units)}, ${upcoming}.`, {
        speak: true,
        sound: 'turnSoon',
        pan: nextPan,
        haptic: 80,
      });
    }
  }, [
    activeRoute,
    announce,
    currentStepIndex,
    gps.position,
    gps.source,
    hasArrived,
    settings.units,
    speakStepInstruction,
  ]);

  const handleSelectDestination = useCallback(
    (place: DestinationPlace) => {
      setSimulating(false);
      setHasArrived(false);
      setOffRouteMeters(null);
      setCurrentStepIndex(0);
      setRouteError(null);
      announcedSoonRef.current.clear();
      announcedNowRef.current.clear();
      simProgressRef.current = 0;
      setActiveDestination(place);
      setActiveTab('navigate');
      setMobileShowMap(false);

      if (!placesLib) {
        // No routing service in this build. The app keeps a straight line to the
        // destination so the compass, the distance and the arrival cue still work,
        // and it says plainly where the turn-by-turn comes from.
        const origin = gps.position ?? FALLBACK_CENTER;
        setActiveRoute(buildDirectRoute(origin, place));
        setRouteError(null);
        const distance = haversineMeters(origin, place.location);
        const bearing = bearingDegrees(origin, place.location);
        const direction = relativeDirectionPhrase(gps.headingDegrees, bearing);
        announce(
          `${place.name} set, ${formatSpokenDistance(distance, settings.units)} away, ${direction}. Open Google Maps when you are ready to walk.`,
          { speak: true, sound: 'routeReady', haptic: [60, 40, 60] }
        );
        return;
      }

      announce(`Calculating walking route to ${place.name}.`, {
        speak: true,
        sound: 'confirm',
        haptic: 50,
      });
    },
    [announce, gps.headingDegrees, gps.position, placesLib, settings.units]
  );

  const handleRouteComputed = useCallback(
    (route: ActiveRoute | null, error: string | null) => {
      setRouteError(error);
      setActiveRoute(route);
      if (error) {
        announce(error, { speak: true, sound: 'error', haptic: [150, 80, 150] });
        return;
      }
      if (route && route.steps.length > 0) {
        const first = route.steps[0];
        const totalDist = formatSpokenDistance(route.totalDistanceMeters, settings.units);
        const mins = Math.max(1, Math.round(route.totalDurationSeconds / 60));
        announce(
          `Route ready to ${route.destination.name}. ${totalDist}, about ${mins} minutes walking. First: ${first.instruction}.`,
          { speak: true, sound: 'routeReady', haptic: [60, 40, 60] }
        );
      }
    },
    [announce, settings.units]
  );

  const handleStopNavigation = useCallback(() => {
    setSimulating(false);
    setActiveDestination(null);
    setActiveRoute(null);
    setRouteError(null);
    setCurrentStepIndex(0);
    setOffRouteMeters(null);
    setHasArrived(false);
    stopSpeaking();
    announce('Navigation ended.', { speak: true, sound: 'toggleOff' });
  }, [announce]);

  const handleStepChange = useCallback(
    (nextIndex: number) => {
      if (!activeRoute) return;
      const clamped = Math.max(0, Math.min(activeRoute.steps.length - 1, nextIndex));
      setCurrentStepIndex(clamped);
      speakStepInstruction(activeRoute, clamped);
    },
    [activeRoute, speakStepInstruction]
  );

  const handleRepeatInstruction = useCallback(() => {
    if (!activeRoute) return;
    const step = activeRoute.steps[currentStepIndex];
    if (!step) return;
    const dist = gps.position ? haversineMeters(gps.position, step.endLocation) : step.distanceMeters;
    speakStepInstruction(activeRoute, currentStepIndex, dist);
  }, [activeRoute, currentStepIndex, gps.position, speakStepInstruction]);

  const handlePingCompass = useCallback(() => {
    if (activeRoute && gps.position) {
      const step = activeRoute.steps[currentStepIndex] ?? null;
      const target = step ? step.endLocation : activeRoute.destination.location;
      const targetBrg = bearingDegrees(gps.position, target);
      const relAngle =
        gps.headingDegrees !== null
          ? ((targetBrg - gps.headingDegrees) % 360 + 360) % 360
          : 0;
      const dist = haversineMeters(gps.position, target);
      playSound('beacon', {
        enabled: true,
        volume: settings.soundVolume,
        relativeAngleDeg: relAngle,
      });
      triggerHaptic(50, settings.haptics);
      const phrase = relativeDirectionPhrase(gps.headingDegrees, targetBrg);
      speakText(`${formatSpokenDistance(dist, settings.units)}, ${phrase}.`, {
        rate: settings.speechRate,
      });
      return;
    }

    playCue('gpsLock', { forceUi: true });
    if (gps.headingDegrees !== null) {
      speakText(`Facing ${cardinalDirection(gps.headingDegrees)}, ${Math.round(gps.headingDegrees)} degrees.`, {
        rate: settings.speechRate,
      });
    } else if (gps.position) {
      speakText('GPS ready. Walk forward or rotate your device to lock compass heading.', {
        rate: settings.speechRate,
      });
    }
  }, [activeRoute, currentStepIndex, gps.headingDegrees, gps.position, playCue, settings.haptics, settings.soundVolume, settings.speechRate, settings.units]);

  const handlePingPlace = useCallback(
    (place: DestinationPlace) => {
      if (!gps.position) return;
      const targetBrg = bearingDegrees(gps.position, place.location);
      const relAngle =
        gps.headingDegrees !== null
          ? ((targetBrg - gps.headingDegrees) % 360 + 360) % 360
          : 0;
      playSound('beacon', {
        enabled: true,
        volume: settings.soundVolume,
        relativeAngleDeg: relAngle,
      });
      triggerHaptic(45, settings.haptics);
      const dist = haversineMeters(gps.position, place.location);
      const dir = relativeDirectionPhrase(gps.headingDegrees, targetBrg);
      speakText(`${place.name}, ${formatSpokenDistance(dist, settings.units)}, ${dir}.`, {
        rate: settings.speechRate,
      });
    },
    [gps.headingDegrees, gps.position, settings.haptics, settings.soundVolume, settings.speechRate, settings.units]
  );

  const handleToggleSimulation = useCallback(() => {
    if (!activeRoute) return;
    if (simulating) {
      setSimulating(false);
      announce('Walk simulation paused.', { speak: true, sound: 'toggleOff' });
    } else {
      simProgressRef.current = 0;
      setHasArrived(false);
      announcedSoonRef.current.clear();
      announcedNowRef.current.clear();
      setSimulating(true);
      announce('Starting walk simulation along the Google Maps route.', {
        speak: true,
        sound: 'toggleOn',
        haptic: 60,
      });
    }
  }, [activeRoute, announce, simulating]);

  const handleToggleBeacon = useCallback(() => {
    setSettings((prev) => {
      const next = !prev.audioBeacon;
      playSound(next ? 'toggleOn' : 'toggleOff', {
        enabled: true,
        volume: prev.soundVolume,
      });
      speakText(next ? 'Spatial audio beacon on.' : 'Spatial audio beacon off.', {
        rate: prev.speechRate,
      });
      return { ...prev, audioBeacon: next };
    });
  }, []);

  const handleSelectExploreCategory = useCallback(
    async (categoryKey: ExploreCategoryKey) => {
      if (!gps.position) return;
      const categoryLabel =
        EXPLORE_CATEGORIES.find((c) => c.key === categoryKey)?.label ?? categoryKey;

      if (!placesLib) {
        // Keyless build: Google Maps does the search, the app hands it over.
        playCue('tap');
        setExploreCategory(categoryKey);
        setExplorePlaces([]);
        setExploreError(null);
        setActiveTab('explore');
        setMobileShowMap(false);
        announce(`Opening ${categoryLabel} near you in Google Maps.`, {
          speak: true,
          sound: 'confirm',
        });
        await openMapsSearch(`${categoryLabel} near me`, gps.position);
        return;
      }

      playCue('tap');
      setExploreCategory(categoryKey);
      setExploreLoading(true);
      setExploreError(null);
      setActiveTab('explore');
      setMobileShowMap(false);

      const catLabel = EXPLORE_CATEGORIES.find((c) => c.key === categoryKey)?.label ?? categoryKey;
      const result = await searchNearbyCategory(placesLib, gps.position, categoryKey);
      setExploreLoading(false);

      if (result.error) {
        setExploreError(result.error);
        setExplorePlaces([]);
        announce(result.error, { speak: true, sound: 'error' });
      } else {
        setExplorePlaces(result.places);
        if (result.places.length > 0) {
          const top = result.places[0];
          const dist = haversineMeters(gps.position, top.location);
          const brg = bearingDegrees(gps.position, top.location);
          const dir = relativeDirectionPhrase(gps.headingDegrees, brg);
          announce(
            `Found ${result.places.length} nearby ${catLabel} options. Closest is ${top.name}, ${formatSpokenDistance(
              dist,
              settings.units
            )}, ${dir}.`,
            { speak: true, sound: 'gpsLock' }
          );
        } else {
          announce(`No nearby ${catLabel} places found.`, { speak: true, sound: 'tap' });
        }
      }
    },
    [announce, gps.headingDegrees, gps.position, placesLib, playCue, settings.units]
  );

  const persistSaved = (next: SavedPlace[]) => {
    setSavedPlaces(next);
    try {
      window.localStorage.setItem(SAVED_PLACES_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  };

  const handleSaveCurrentDestination = () => {
    if (!activeDestination) return;
    const item: SavedPlace = {
      id: `${Date.now()}`,
      label: activeDestination.name,
      placeId: activeDestination.placeId,
      name: activeDestination.address || activeDestination.name,
      location: activeDestination.location,
      savedAt: new Date().toISOString(),
    };
    persistSaved([item, ...savedPlaces].slice(0, 20));
    announce(`Saved ${activeDestination.name} to your places.`, {
      speak: true,
      sound: 'confirm',
      haptic: 60,
    });
  };

  const handleAddCurrentGpsSaved = (label: string) => {
    if (!gps.position) return;
    const item: SavedPlace = {
      id: `${Date.now()}`,
      label,
      name: `${gps.position.lat.toFixed(4)}, ${gps.position.lng.toFixed(4)}`,
      location: gps.position,
      savedAt: new Date().toISOString(),
    };
    persistSaved([item, ...savedPlaces].slice(0, 20));
    announce(`Saved your current location as ${label}.`, {
      speak: true,
      sound: 'confirm',
      haptic: 60,
    });
  };

  const handleNavigateSaved = async (saved: SavedPlace) => {
    if (saved.placeId && placesLib) {
      const live = await fetchDestinationById(placesLib, saved.placeId);
      if (live) {
        handleSelectDestination(live);
        return;
      }
    }
    handleSelectDestination({
      placeId: saved.placeId || saved.id,
      name: saved.label,
      address: saved.name,
      location: saved.location,
    });
  };

  const handleAskAssist = useCallback(
    async (question: string, mode: 'assist' | 'where_am_i' = 'assist') => {
      playCue('tap');
      const userMsg: AssistMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: mode === 'where_am_i' ? 'Where am I right now?' : question,
        timestamp: new Date().toISOString(),
      };
      setAssistMessages((prev) => [...prev, userMsg]);
      setAssistLoading(true);
      setActiveTab('assist');
      setMobileShowMap(false);

      try {
        const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
        if (!apiBase) {
          // No orientation server in this build. Answer from the phone's own fix
          // and the places he saved, and say what it cannot know.
          const answer = localOrientationAnswer({
            mode,
            gps,
            savedPlaces,
            activeRoute,
            units: settings.units,
          });
          setAssistMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: 'assistant',
              text: answer,
              places: [],
              timestamp: new Date().toISOString(),
            },
          ]);
          playCue('confirm');
          speakText(answer, { rate: settings.speechRate });
          setLiveAnnouncement(answer);
          return;
        }
        const res = await fetch(`${apiBase}/api/guide`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question,
            mode,
            latitude: gps.position?.lat,
            longitude: gps.position?.lng,
            heading: gps.headingDegrees,
            destinationName: activeRoute?.destination.name,
            currentInstruction: activeRoute?.steps?.[currentStepIndex]?.instruction,
          }),
        });
        const data = (await res.json()) as {
          text?: string;
          places?: AssistMessage['places'];
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || 'Unable to get orientation info.');
        }

        const replyText = data.text || 'No location details returned.';
        setAssistMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: replyText,
            places: Array.isArray(data.places) ? data.places : [],
            timestamp: new Date().toISOString(),
          },
        ]);
        playCue('confirm');
        speakText(replyText, { rate: settings.speechRate });
        setLiveAnnouncement(replyText);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to reach orientation assistant.';
        setAssistMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'assistant',
            text: message,
            error: true,
            timestamp: new Date().toISOString(),
          },
        ]);
        playCue('error');
        speakText(message, { rate: settings.speechRate });
      } finally {
        setAssistLoading(false);
      }
    },
    [activeRoute, currentStepIndex, gps, playCue, savedPlaces, settings.speechRate, settings.units]
  );

  const handleWhereAmI = useCallback(() => {
    void handleAskAssist(
      'Where am I right now? Give the nearest street, neighborhood, and 2 or 3 recognizable nearby places with approximate directions.',
      'where_am_i'
    );
  }, [handleAskAssist]);

  const handleVoiceCommandText = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      const lower = text.toLowerCase();
      setVoiceFeedback(`Heard: "${text}"`);

      if (lower.includes('where am i') || lower.includes('my location') || lower.includes('around me')) {
        handleWhereAmI();
        return;
      }
      if (lower.includes('repeat') || lower === 'again' || lower.includes('say that again')) {
        handleRepeatInstruction();
        return;
      }
      if (lower.includes('beacon')) {
        handleToggleBeacon();
        return;
      }
      if (lower.includes('next step')) {
        handleStepChange(currentStepIndex + 1);
        return;
      }
      if (lower.includes('previous step') || lower.includes('go back')) {
        handleStepChange(currentStepIndex - 1);
        return;
      }
      if (lower.includes('stop navigation') || lower.includes('end walk') || lower === 'stop' || lower === 'cancel') {
        handleStopNavigation();
        return;
      }
      if (lower.includes('simulate')) {
        handleToggleSimulation();
        return;
      }

      const categoryMatch: Array<[string[], ExploreCategoryKey]> = [
        [['bus', 'train', 'subway', 'transit', 'station'], 'transit'],
        [['pharmacy', 'drugstore', 'medicine'], 'pharmacy'],
        [['cafe', 'coffee', 'bakery'], 'cafe'],
        [['grocery', 'supermarket', 'food store', 'market'], 'grocery'],
        [['hospital', 'clinic', 'doctor', 'urgent care'], 'hospital'],
        [['bank', 'atm', 'cash'], 'bank'],
        [['park', 'garden'], 'park'],
        [['library'], 'library'],
      ];
      if (lower.includes('nearest') || lower.includes('closest') || lower.includes('find a') || lower.includes('find me')) {
        for (const [keywords, catKey] of categoryMatch) {
          if (keywords.some((kw) => lower.includes(kw))) {
            void handleSelectExploreCategory(catKey);
            return;
          }
        }
      }

      const navMatch = /^(?:navigate to|take me to|walk to|go to|directions to)\s+(.+)$/i.exec(text);
      if (navMatch) {
        const destQuery = navMatch[1].trim();
        if (!placesLib) {
          announce(`Opening ${destQuery} in Google Maps.`, { speak: true, sound: 'confirm' });
          await openMapsSearch(destQuery, gps.position);
          return;
        }
        announce(`Searching for ${destQuery}.`, { speak: true });
        const found = await searchDestinationByQuery(placesLib, destQuery, gps.position);
        if (found) {
          handleSelectDestination(found);
        } else {
          announce(`Could not find ${destQuery} nearby. Try another name.`, {
            speak: true,
            sound: 'error',
          });
        }
        return;
      }

      void handleAskAssist(text, 'assist');
    },
    [
      announce,
      currentStepIndex,
      gps.position,
      handleAskAssist,
      handleRepeatInstruction,
      handleSelectDestination,
      handleSelectExploreCategory,
      handleStepChange,
      handleStopNavigation,
      handleToggleBeacon,
      handleToggleSimulation,
      handleWhereAmI,
      placesLib,
    ]
  );

  const toggleVoiceListening = useCallback(() => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      playCue('listeningStop');
      return;
    }

    const rec = createSpeechRecognition();
    if (!rec) {
      playCue('error');
      setVoiceFeedback('Voice recognition is not supported in this browser. Try Chrome or Safari.');
      speakText('Voice commands are not supported in this browser. Use the large on-screen buttons.');
      return;
    }

    playCue('listeningStart');
    triggerHaptic(70, settings.haptics);
    stopSpeaking();
    setVoiceFeedback('Listening… say "Where am I", "Nearest pharmacy", or "Take me to…"');
    setListening(true);
    recognitionRef.current = rec;

    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) {
        void handleVoiceCommandText(transcript);
      }
    };
    rec.onerror = () => {
      setListening(false);
      playCue('error');
      setVoiceFeedback('Did not catch that. Tap Voice to try again.');
    };
    rec.onend = () => {
      setListening(false);
    };

    try {
      rec.start();
    } catch {
      setListening(false);
    }
  }, [handleVoiceCommandText, listening, playCue, settings.haptics]);

  // Accessible keyboard shortcuts (R = Repeat, M = Mute, W = Where Am I, B = Beacon)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'r') handleRepeatInstruction();
      else if (key === 'm') stopSpeaking();
      else if (key === 'w') handleWhereAmI();
      else if (key === 'b') handleToggleBeacon();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRepeatInstruction, handleToggleBeacon, handleWhereAmI]);

  return (
    <div
      className={`flex flex-col flex-1 min-h-0 bg-[var(--bg)] text-[var(--fg)] ${
        settings.theme === 'light' ? 'theme-light' : ''
      }`}
    >
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      <a
        href="#main-panel"
        className="sr-only-focusable fixed top-2 left-2 z-50 px-4 py-2 bg-[var(--accent)] text-[var(--accent-fg)] font-bold rounded-lg"
      >
        Skip to navigation controls
      </a>

      <AppUpdateBanner
        needRefresh={pwaNeedRefresh}
        onApplyUpdate={onApplyUpdate}
        onDismiss={onDismissUpdate}
      />

      <OfflineIndicator />

      {/* Top Bar Contract: 1 row, 3 zones, gap-8, single-line controls */}
      <header className="h-[60px] shrink-0 bg-[var(--surface)] border-b-2 border-[var(--border)] px-4 lg:px-6 flex items-center justify-between gap-8 z-30">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            switchTab('navigate', false);
          }}
          className="text-xl font-bold tracking-tight text-[var(--fg)] whitespace-nowrap shrink-0"
        >
          Blind Nav
        </a>

        <nav
          aria-label="Main navigation"
          className="hidden md:flex items-center gap-6 text-sm font-bold text-[var(--fg-muted)]"
        >
          {([
            ['navigate', 'Navigate'],
            ['explore', 'Explore'],
            ['places', 'Places'],
            ['assist', 'Assist'],
          ] as [AppTab, string][]).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => switchTab(id)}
              aria-current={activeTab === id ? 'page' : undefined}
              className={`min-h-[44px] px-1 border-b-3 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === id
                  ? 'border-[var(--accent)] text-[var(--fg)]'
                  : 'border-transparent hover:text-[var(--fg)]'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={toggleVoiceListening}
            aria-pressed={listening}
            aria-label={listening ? 'Stop voice command listening' : 'Start voice command'}
            className={`min-h-[44px] px-4 rounded-xl text-sm font-bold inline-flex items-center gap-2 active:scale-[0.97] transition-all whitespace-nowrap shrink-0 ${
              listening
                ? 'bg-[var(--danger)] text-[#090C10]'
                : 'bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]'
            }`}
          >
            {listening ? (
              <>
                <MicOff className="w-4 h-4" aria-hidden="true" />
                Listening
              </>
            ) : (
              <>
                <Mic className="w-4 h-4" aria-hidden="true" />
                Voice
              </>
            )}
          </button>
        </div>
      </header>

      {voiceFeedback && (
        <div
          role="status"
          aria-live="polite"
          className="shrink-0 px-4 py-2 bg-[var(--surface-elevated)] border-b border-[var(--border)] flex items-center justify-between gap-2 text-xs text-[var(--fg)]"
        >
          <span className="truncate font-medium">{voiceFeedback}</span>
          <button
            type="button"
            onClick={() => setVoiceFeedback(null)}
            className="text-[var(--accent)] font-bold whitespace-nowrap px-2 py-1"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Split-Screen Workspace */}
      <main className="flex-1 min-h-0 flex flex-col lg:flex-row pb-[68px] lg:pb-0">
        <aside
          id="main-panel"
          className={`w-full lg:w-[460px] xl:w-[500px] shrink-0 bg-[var(--bg)] lg:border-r-2 border-[var(--border)] flex flex-col min-h-0 ${
            mobileShowMap ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="flex-1 min-h-0 overflow-y-auto panel-scroll p-4 lg:p-6">
            {activeTab === 'navigate' && (
              <NavigatePanel
                gps={gps}
                activeDestination={activeDestination}
                activeRoute={activeRoute}
                routeError={routeError}
                currentStepIndex={currentStepIndex}
                offRouteMeters={offRouteMeters}
                hasArrived={hasArrived}
                simulating={simulating}
                audioBeacon={settings.audioBeacon}
                savedPlaces={savedPlaces}
                units={settings.units}
                onSelectDestination={handleSelectDestination}
                onSelectSavedPlace={(s) => void handleNavigateSaved(s)}
                onToggleGpsTracking={() =>
                  setGps((prev) => {
                    const next = !prev.tracking;
                    playCue(next ? 'toggleOn' : 'toggleOff', { forceUi: true });
                    return { ...prev, tracking: next };
                  })
                }
                onToggleBeacon={handleToggleBeacon}
                onPingCompass={handlePingCompass}
                onWhereAmI={handleWhereAmI}
                onRequestGps={() => requestImmediateGps(true)}
                onRepeatInstruction={handleRepeatInstruction}
                onStepChange={handleStepChange}
                onStopNavigation={handleStopNavigation}
                onRecalculateRoute={() => {
                  setRecalcCounter((n) => n + 1);
                  setOffRouteMeters(null);
                  announce('Recalculating walking route from your current GPS position.', {
                    speak: true,
                    sound: 'confirm',
                  });
                }}
                onToggleSimulation={handleToggleSimulation}
                onSaveCurrentDestination={handleSaveCurrentDestination}
              />
            )}

            {activeTab === 'explore' && (
              <ExplorePanel
                gps={gps}
                activeCategory={exploreCategory}
                places={explorePlaces}
                loading={exploreLoading}
                error={exploreError}
                units={settings.units}
                onSelectCategory={(k) => void handleSelectExploreCategory(k)}
                onNavigateTo={handleSelectDestination}
                onSpeakText={(t) => speakText(t, { rate: settings.speechRate })}
                onPingPlace={handlePingPlace}
              />
            )}

            {activeTab === 'places' && (
              <PlacesSettingsPanel
                gps={gps}
                savedPlaces={savedPlaces}
                settings={settings}
                pwaNeedRefresh={pwaNeedRefresh}
                pwaOfflineReady={pwaOfflineReady}
                pwaCheckingUpdate={pwaCheckingUpdate}
                pwaUpdateStatus={pwaUpdateStatus}
                onCheckForUpdates={onCheckForUpdates}
                onApplyUpdate={onApplyUpdate}
                onAddCurrentLocation={handleAddCurrentGpsSaved}
                onNavigateSaved={(s) => void handleNavigateSaved(s)}
                onDeleteSaved={(id) => {
                  playCue('toggleOff');
                  persistSaved(savedPlaces.filter((p) => p.id !== id));
                }}
                onUpdateSettings={updateSettings}
                onTestAudio={() => {
                  playSound('routeReady', { enabled: true, volume: settings.soundVolume });
                  speakText(
                    'Blind Nav voice and spatial sound effects are ready. Left and right turns pan to your left or right ear.',
                    { rate: settings.speechRate }
                  );
                }}
              />
            )}

            {activeTab === 'assist' && (
              <AssistPanel
                gps={gps}
                messages={assistMessages}
                loading={assistLoading}
                onAsk={(q, mode) => void handleAskAssist(q, mode)}
                onSpeakText={(t) => speakText(t, { rate: settings.speechRate })}
              />
            )}
          </div>
        </aside>

        <section
          aria-label="Live GPS walking map"
          className={`flex-1 min-h-[380px] lg:min-h-0 relative ${
            mobileShowMap ? 'block' : 'hidden lg:block'
          }`}
        >
          {apiKeyAvailable ? (
            <BlindNavMap
              gps={gps}
              activeDestination={activeDestination}
              activeRoute={activeRoute}
              currentStepIndex={currentStepIndex}
              explorePlaces={explorePlaces}
              units={settings.units}
              recalcCounter={recalcCounter}
              onRouteComputed={handleRouteComputed}
              onSelectExplorePlace={handleSelectDestination}
              onRequestGps={() => requestImmediateGps(true)}
            />
          ) : (
            <Wayfinder
              gps={gps}
              destination={activeDestination}
              route={activeRoute}
              units={settings.units}
              audioBeacon={settings.audioBeacon}
              onToggleBeacon={handleToggleBeacon}
              onOpenMaps={() => {
                if (!activeDestination) return;
                void openMapsNavigation(activeDestination.location, gps.position);
              }}
              onPingCompass={handlePingCompass}
              onRequestGps={() => requestImmediateGps(true)}
            />
          )}
        </section>
      </main>

      {/* Mobile Fixed Thumb-Zone Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-[68px] bg-[var(--surface)] border-t-2 border-[var(--border)] grid grid-cols-5 items-center"
      >
        {([
          { id: 'navigate', label: 'Navigate', Icon: Navigation },
          { id: 'explore', label: 'Explore', Icon: Compass },
          { id: 'places', label: 'Places', Icon: Bookmark },
          { id: 'assist', label: 'Assist', Icon: MessageSquare },
        ] as const).map(({ id, label, Icon }) => {
          const active = !mobileShowMap && activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => switchTab(id, false)}
              aria-current={active ? 'page' : undefined}
              className={`h-full flex flex-col items-center justify-center gap-1 text-[11px] font-bold transition-colors ${
                active ? 'text-[var(--accent)]' : 'text-[var(--fg-muted)]'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => {
            playCue('tap');
            setMobileShowMap((v) => !v);
          }}
          aria-pressed={mobileShowMap}
          className={`h-full flex flex-col items-center justify-center gap-1 text-[11px] font-bold transition-colors ${
            mobileShowMap ? 'text-[var(--accent)]' : 'text-[var(--fg-muted)]'
          }`}
        >
          <MapIcon className="w-5 h-5" aria-hidden="true" />
          <span>Map</span>
        </button>
      </nav>
    </div>
  );
}

type WorkspaceShellProps = Omit<WorkspaceProps, 'placesLib'>;

/** The Google Maps provider, used only when a key was compiled in. */
function GoogleWorkspace(props: WorkspaceShellProps) {
  const placesLib = useMapsLibrary('places');
  return <BlindNavWorkspace {...props} placesLib={placesLib} />;
}

/** The keyless provider: no map, no places library, Google Maps by intent. */
function KeylessWorkspace(props: WorkspaceShellProps) {
  return <BlindNavWorkspace {...props} placesLib={null} />;
}

export default function App() {
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateStatusMessage, setUpdateStatusMessage] = useState<string | null>(null);
  const swRegRef = useRef<ServiceWorkerRegistration | null>(null);
  const announcedUpdateRef = useRef(false);
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      swRegRef.current = registration ?? null;
    },
    onRegisterError(err) {
      console.error('PWA registration error:', err);
    },
  });

  useEffect(() => {
    const handler = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Announce update aloud when downloaded & waiting
  useEffect(() => {
    if (needRefresh && !announcedUpdateRef.current) {
      announcedUpdateRef.current = true;
      setUpdateStatusMessage('New update ready to install.');
      playSound('confirm', { enabled: true, volume: 0.7 });
      speakText('A new Blind Nav update is ready. Tap Update Now at the top of the screen.');
    }
  }, [needRefresh]);

  // Periodically check for updates in the background and whenever the user returns to the app
  useEffect(() => {
    const checkQuietly = () => {
      if (swRegRef.current) {
        void swRegRef.current.update().catch(() => {});
      }
    };
    const interval = window.setInterval(checkQuietly, 15 * 60 * 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkQuietly();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const handleCheckForUpdates = useCallback(async () => {
    setCheckingUpdate(true);
    setUpdateStatusMessage('Checking for updates…');
    try {
      const reg = swRegRef.current ?? (await navigator.serviceWorker?.getRegistration());
      if (!reg) {
        setUpdateStatusMessage('You are running the latest version.');
        speakText('You are running the latest version of Blind Nav.');
        return;
      }
      swRegRef.current = reg;
      await reg.update();
      window.setTimeout(() => {
        if (reg.waiting || reg.installing) {
          setUpdateStatusMessage('Downloading update… it will appear at the top when ready.');
        } else {
          setUpdateStatusMessage('You are up to date.');
          speakText('Blind Nav is up to date.');
        }
      }, 600);
    } catch {
      setUpdateStatusMessage('Could not check for updates right now. Try again when online.');
    } finally {
      window.setTimeout(() => setCheckingUpdate(false), 650);
    }
  }, []);

  const handleApplyUpdate = useCallback(() => {
    setUpdateStatusMessage('Updating Blind Nav…');
    void updateServiceWorker(true);
  }, [updateServiceWorker]);

  const workspaceProps = {
    pwaNeedRefresh: needRefresh,
    pwaOfflineReady: offlineReady,
    pwaCheckingUpdate: checkingUpdate,
    pwaUpdateStatus: updateStatusMessage,
    onCheckForUpdates: () => void handleCheckForUpdates(),
    onApplyUpdate: handleApplyUpdate,
    onDismissUpdate: () => setNeedRefresh(false),
  };

  return (
    <div id="top" className="h-screen w-full flex flex-col overflow-hidden bg-[#090C10]">
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {apiKey ? (
        <APIProvider apiKey={apiKey} language="en">
          <GoogleWorkspace apiKeyAvailable={true} {...workspaceProps} />
        </APIProvider>
      ) : (
        <KeylessWorkspace apiKeyAvailable={false} {...workspaceProps} />
      )}
    </div>
  );
}
