import { AppUpdater, isNativeApp, type AppVersionInfo, type UpdateManifestInfo } from './nativeBridge';

/**
 * The in-app updater, the same shape as Basira's.
 *
 * The app reads a small manifest published with each release, compares the
 * version code in it with the version code of the copy installed on the phone,
 * and only then offers to download. The APK is checked against the SHA-256 in
 * the manifest before it is handed to Android, and Android itself checks that
 * the new APK is signed with the same key as the installed one before it will
 * replace it. Nothing installs without the user tapping the system prompt.
 */

/**
 * The manifest is an asset of the newest release, so this address does not
 * change from version to version.
 */
export const UPDATE_MANIFEST_URL =
  'https://github.com/ahmedouaddi/Blindnav1/releases/latest/download/update.json';

export const APK_DOWNLOAD_PAGE = 'https://github.com/ahmedouaddi/Blindnav1/releases/latest';

export type UpdateCheckResult =
  | { status: 'unsupported' }
  | { status: 'up-to-date'; installed: AppVersionInfo }
  | { status: 'available'; installed: AppVersionInfo; manifest: UpdateManifestInfo }
  | { status: 'failed'; message: string };

export function updaterSupported(): boolean {
  return isNativeApp();
}

export async function installedVersion(): Promise<AppVersionInfo | null> {
  if (!isNativeApp()) return null;
  try {
    return await AppUpdater.getVersion();
  } catch {
    return null;
  }
}

export async function checkForUpdate(url: string = UPDATE_MANIFEST_URL): Promise<UpdateCheckResult> {
  if (!isNativeApp()) return { status: 'unsupported' };
  const installed = await installedVersion();
  if (!installed) {
    return { status: 'failed', message: 'This build cannot read its own version number.' };
  }
  try {
    const manifest = await AppUpdater.check({ url });
    return manifest.available
      ? { status: 'available', installed, manifest }
      : { status: 'up-to-date', installed };
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'Could not reach the update server.';
    return { status: 'failed', message };
  }
}

/** Download and verify the new APK, then hand it to the installer. */
export async function downloadAndInstall(
  manifest: UpdateManifestInfo,
  onProgress: (percent: number) => void
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!isNativeApp()) {
    return { ok: false, message: 'Updates are only available in the installed app.' };
  }

  let listener: { remove: () => void } | null = null;
  try {
    listener = await AppUpdater.addListener('downloadProgress', (progress: { percent: number }) => {
      onProgress(progress.percent);
    });
  } catch {
    listener = null;
  }

  try {
    const fileName = `BlindNav-${manifest.versionName}.apk`;
    const downloaded = await AppUpdater.download({
      url: manifest.apkUrl,
      sha256: manifest.sha256,
      fileName,
    });
    onProgress(100);
    await AppUpdater.install({ path: downloaded.path });
    return { ok: true };
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'The download did not finish. Nothing on your phone has changed.';
    return { ok: false, message };
  } finally {
    listener?.remove();
  }
}
