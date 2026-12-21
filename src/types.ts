export type AppTab = 'navigate' | 'explore' | 'places' | 'assist';

export type DistanceUnit = 'metric' | 'imperial';

export type SpeechVerbosity = 'concise' | 'detailed';

export type ThemeMode = 'dark' | 'light';

export type ExploreCategoryKey =
  | 'transit'
  | 'pharmacy'
  | 'cafe'
  | 'grocery'
  | 'hospital'
  | 'bank'
  | 'park'
  | 'library';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface GpsState {
  position: LatLngPoint | null;
  accuracyMeters: number | null;
  headingDegrees: number | null;
  speedMps: number | null;
  timestamp: number | null;
  source: 'gps' | 'simulated' | 'fallback';
  tracking: boolean;
  error: string | null;
}

export interface NavStep {
  index: number;
  instruction: string;
  maneuver: string;
  distanceMeters: number;
  durationSeconds: number;
  startLocation: LatLngPoint;
  endLocation: LatLngPoint;
  path: LatLngPoint[];
}

export interface ActiveRoute {
  destination: DestinationPlace;
  steps: NavStep[];
  fullPath: LatLngPoint[];
  totalDistanceMeters: number;
  totalDurationSeconds: number;
  computedAt: number;
}

export interface DestinationPlace {
  placeId: string;
  name: string;
  address?: string;
  location: LatLngPoint;
  rating?: number;
  userRatingCount?: number;
  primaryType?: string;
  googleMapsURI?: string;
  websiteURI?: string;
  editorialSummary?: string;
}

export interface SavedPlace {
  id: string;
  label: string;
  placeId?: string;
  name: string;
  location: LatLngPoint;
  savedAt: string;
}

export interface AccessibilitySettings {
  theme: ThemeMode;
  units: DistanceUnit;
  autoSpeak: boolean;
  speechRate: number; // 0.8 | 1.0 | 1.2 | 1.4
  verbosity: SpeechVerbosity;
  audioChimes: boolean;
  audioBeacon: boolean;
  uiSounds: boolean;
  soundVolume: number; // 0.2 to 1.0
  haptics: boolean;
}

export interface GroundedPlace {
  name: string;
  url: string;
  reviewSnippets: string[];
}

export interface AssistMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  places?: GroundedPlace[];
  error?: boolean;
  timestamp: string;
}
