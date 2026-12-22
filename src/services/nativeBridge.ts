import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * The two pieces of the Android shell the web app needs.
 *
 * They live here, behind one module, so nothing in the UI has to know whether it
 * is running inside the app or in a browser tab.
 */

export interface AppVersionInfo {
  versionCode: number;
  versionName: string;
}

export interface UpdateManifestInfo {
  /** True when the published version is newer than the installed one. */
  available: boolean;
  versionCode: number;
  versionName: string;
  changelog: string;
  apkUrl: string;
  sha256: string;
  size: number;
}

export interface DownloadProgress {
  percent: number;
  bytesLeft: number;
}

export interface AppUpdaterPlugin {
  /** The version of the app that is actually installed on the phone. */
  getVersion(): Promise<AppVersionInfo>;
  /** Fetch the published manifest and compare it with what is installed. */
  check(options: { url: string }): Promise<UpdateManifestInfo>;
  /** Download the APK, verify its SHA-256, and return the verified file path. */
  download(options: { url: string; sha256: string; fileName: string }): Promise<{ path: string; bytes: number }>;
  /** Hand the verified APK to Android's installer. The user confirms the install. */
  install(options: { path: string }): Promise<void>;
  addListener(
    eventName: 'downloadProgress',
    listener: (progress: DownloadProgress) => void
  ): Promise<{ remove: () => void }>;
}

export const AppUpdater = registerPlugin<AppUpdaterPlugin>('AppUpdater');

export interface MapsLauncherPlugin {
  /**
   * Open a maps: or https: link with whatever app can handle it. `fallbackUrl`
   * is opened when the first link has no handler, which is how the Google Maps
   * navigation intent falls back to the Google Maps web page.
   */
  open(options: { url: string; fallbackUrl?: string }): Promise<{ opened: boolean }>;
}

export const MapsLauncher = registerPlugin<MapsLauncherPlugin>('MapsLauncher');


export interface GeolocationCoordinates {
  latitude: number;
  longitude: number;
  accuracy: number;
  altitude: number | null;
  altitudeAccuracy: number | null;
  heading: number | null;
  speed: number | null;
}

export interface GeolocationPosition {
  coords: GeolocationCoordinates;
  timestamp: number;
}

export interface GeolocationPermissionState {
  location: 'granted' | 'denied' | 'prompt' | 'prompt-with-rationale';
}

export interface NativeGeolocationPlugin {
  /** Asks Android for the location permission. Without this the WebView can
   *  never get a fix, no matter what the manifest declares. */
  requestPermissions(): Promise<GeolocationPermissionState>;
  checkPermissions(): Promise<GeolocationPermissionState>;
  getCurrentPosition(options?: {
    enableHighAccuracy?: boolean;
    timeout?: number;
    maximumAge?: number;
  }): Promise<GeolocationPosition>;
  watchPosition(
    options: { enableHighAccuracy?: boolean; timeout?: number; maximumAge?: number },
    callback: (position: GeolocationPosition | null, error?: { message: string; code?: number }) => void
  ): Promise<string>;
  clearWatch(options: { id: string }): Promise<void>;
}

export const NativeGeolocation = registerPlugin<NativeGeolocationPlugin>('Geolocation');

/** True inside the Android app, false in a browser tab or the home-screen web app. */
export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}
