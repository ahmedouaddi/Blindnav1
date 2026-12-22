import {
  NativeGeolocation,
  isNativeApp,
  type GeolocationPosition as NativePosition,
} from './nativeBridge';

/**
 * Where the phone's position comes from.
 *
 * Inside the Android app this goes through Capacitor's Geolocation plugin, and
 * the reason is not tidiness: the WebView's own `navigator.geolocation` cannot
 * get a fix unless the app already holds the Android location permission, and
 * nothing else in the app asks for it. Declaring the permission in the manifest
 * is not the same as being granted it. That is why the first install could show
 * the map and then sit there with no position at all.
 *
 * In a browser tab the ordinary `navigator.geolocation` is used, and the browser
 * asks for permission itself.
 */

export interface PositionOptions {
  enableHighAccuracy?: boolean;
  timeout?: number;
  maximumAge?: number;
}

export type PositionResult = NativePosition;

export interface PositionError {
  code: number;
  message: string;
}

const DENIED = 1;
const UNAVAILABLE = 2;
const TIMEOUT = 3;

function toWebError(error: { message?: string; code?: number } | undefined): PositionError {
  const message = error?.message || 'Location is not available right now.';
  const lower = message.toLowerCase();
  let code = UNAVAILABLE;
  if (lower.includes('denied') || lower.includes('permission')) code = DENIED;
  else if (lower.includes('timeout') || lower.includes('timed out')) code = TIMEOUT;
  return { code, message };
}

/** Asks for the Android location permission once. Returns true when we may read a position. */
export async function ensureLocationPermission(): Promise<boolean> {
  if (!isNativeApp()) return true;
  try {
    const current = await NativeGeolocation.checkPermissions();
    if (current.location === 'granted') return true;
    const asked = await NativeGeolocation.requestPermissions();
    return asked.location === 'granted';
  } catch {
    // The plugin is missing (an older build). Fall through to the WebView path
    // and let it fail honestly rather than crashing here.
    return true;
  }
}

export function getCurrentPosition(
  options: PositionOptions,
  onSuccess: (position: PositionResult) => void,
  onError: (error: PositionError) => void
): void {
  if (isNativeApp()) {
    void (async () => {
      try {
        const granted = await ensureLocationPermission();
        if (!granted) {
          onError({
            code: DENIED,
            message: 'Location permission was refused. Blind Nav cannot guide you without it.',
          });
          return;
        }
        const position = await NativeGeolocation.getCurrentPosition(options);
        onSuccess(position);
      } catch (error) {
        onError(toWebError(error as { message?: string }));
      }
    })();
    return;
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    onError({ code: UNAVAILABLE, message: 'Location services are not supported in this browser.' });
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (position) => onSuccess(position as unknown as PositionResult),
    (error) => onError({ code: error.code, message: error.message }),
    options
  );
}

/** Starts watching the position. Returns the function that stops it. */
export function watchPosition(
  options: PositionOptions,
  onSuccess: (position: PositionResult) => void,
  onError: (error: PositionError) => void
): () => void {
  if (isNativeApp()) {
    let watchId: string | null = null;
    let stopped = false;

    void (async () => {
      try {
        const granted = await ensureLocationPermission();
        if (!granted) {
          onError({
            code: DENIED,
            message: 'Location permission was refused. Blind Nav cannot guide you without it.',
          });
          return;
        }
        if (stopped) return;
        watchId = await NativeGeolocation.watchPosition(options, (position, error) => {
          if (position) onSuccess(position);
          else if (error) onError(toWebError(error));
        });
        if (stopped && watchId) {
          void NativeGeolocation.clearWatch({ id: watchId });
          watchId = null;
        }
      } catch (error) {
        onError(toWebError(error as { message?: string }));
      }
    })();

    return () => {
      stopped = true;
      if (watchId) {
        void NativeGeolocation.clearWatch({ id: watchId });
        watchId = null;
      }
    };
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    onError({ code: UNAVAILABLE, message: 'Location services are not supported in this browser.' });
    return () => {};
  }

  const id = navigator.geolocation.watchPosition(
    (position) => onSuccess(position as unknown as PositionResult),
    (error) => onError({ code: error.code, message: error.message }),
    options
  );
  return () => navigator.geolocation.clearWatch(id);
}
