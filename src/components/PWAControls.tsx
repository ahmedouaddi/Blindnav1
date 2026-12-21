import { useEffect, useState } from 'react';
import { CheckCircle2, Download, RefreshCw, Share2, WifiOff } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { APP_VERSION } from '../version';
import { isNativeApp, type AppVersionInfo, type UpdateManifestInfo } from '../services/nativeBridge';
import {
  APK_DOWNLOAD_PAGE,
  checkForUpdate,
  downloadAndInstall,
  installedVersion,
  updaterSupported,
} from '../services/updater';

export { APP_VERSION };

interface AppUpdateBannerProps {
  needRefresh: boolean;
  onApplyUpdate: () => void;
  onDismiss: () => void;
}

export function AppUpdateBanner({
  needRefresh,
  onApplyUpdate,
  onDismiss,
}: AppUpdateBannerProps) {
  if (!needRefresh) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="shrink-0 bg-[#FFD43B] text-[#090C10] px-4 py-2.5 border-b-2 border-[#090C10] flex flex-wrap items-center justify-between gap-3 z-50"
    >
      <span className="text-sm font-bold">
        A new Blind Nav update is ready.
      </span>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onApplyUpdate}
          className="min-h-[40px] px-4 rounded-lg bg-[#090C10] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:opacity-90 active:scale-[0.98] transition-all whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          Update Now
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="min-h-[40px] px-3 rounded-lg border border-[#090C10]/40 text-[#090C10] text-xs font-bold hover:bg-[#090C10]/10 transition-colors whitespace-nowrap"
        >
          Later
        </button>
      </div>
    </div>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="shrink-0 bg-[#3B181A] border-b-2 border-[#FF8787] text-[#FF8787] px-4 py-2 text-xs font-bold flex items-center justify-center gap-2 z-40"
    >
      <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>Offline mode — the app still works, but the map and the update check need internet.</span>
    </div>
  );
}

interface PWAUpdateAndInstallSectionProps {
  needRefresh: boolean;
  offlineReady: boolean;
  checkingUpdate: boolean;
  updateStatusMessage: string | null;
  onCheckForUpdates: () => void;
  onApplyUpdate: () => void;
}

export function PWAUpdateAndInstallSection(props: PWAUpdateAndInstallSectionProps) {
  return (
    <section
      aria-label="App installation and updates"
      className="pt-5 border-t-2 border-[var(--border)] space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-[var(--fg)]">App &amp; Updates</h2>
        <span className="font-mono-num text-xs font-bold text-[var(--fg-muted)]">
          v{APP_VERSION}
        </span>
      </div>
      {updaterSupported() ? <NativeUpdateSection /> : <WebUpdateSection {...props} />}
    </section>
  );
}

/**
 * The installed Android app updating itself, the way Basira does it: a manifest
 * the app reads, a version comparison, a verified download, and Android's own
 * installer at the end.
 */
function NativeUpdateSection() {
  const [installed, setInstalled] = useState<AppVersionInfo | null>(null);
  const [manifest, setManifest] = useState<UpdateManifestInfo | null>(null);
  const [busy, setBusy] = useState<'idle' | 'checking' | 'downloading'>('idle');
  const [percent, setPercent] = useState(0);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void installedVersion().then((info) => {
      if (!cancelled) setInstalled(info);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleCheck = async () => {
    setBusy('checking');
    setStatus('Checking for a newer version…');
    const result = await checkForUpdate();
    if (result.status === 'available') {
      setManifest(result.manifest);
      setInstalled(result.installed);
      setStatus(
        `Version ${result.manifest.versionName} is available. You have ${result.installed.versionName}.`
      );
    } else if (result.status === 'up-to-date') {
      setManifest(null);
      setInstalled(result.installed);
      setStatus(`You are on the newest version, ${result.installed.versionName}.`);
    } else if (result.status === 'failed') {
      setStatus(`Could not check for updates. ${result.message}`);
    } else {
      setStatus('This copy cannot update itself.');
    }
    setBusy('idle');
  };

  const handleInstall = async () => {
    if (!manifest) return;
    setBusy('downloading');
    setPercent(0);
    setStatus(`Downloading version ${manifest.versionName}.`);
    const result = await downloadAndInstall(manifest, (value) => {
      setPercent(value);
      setStatus(`Downloading version ${manifest.versionName}. ${value} percent.`);
    });
    if (result.ok) {
      setStatus('Downloaded and verified. Android will ask you to confirm the install.');
    } else {
      setStatus(result.message);
    }
    setBusy('idle');
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-[var(--fg-muted)]">
        Blind Nav updates itself. It reads a small file from its own release page, and only
        downloads when there is something newer than what is on this phone.
      </p>

      <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--fg-muted)]">
        Installed version:{' '}
        <span className="font-mono-num font-bold text-[var(--fg)]">
          {installed ? `${installed.versionName} (${installed.versionCode})` : '…'}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2.5">
        {manifest ? (
          <button
            type="button"
            onClick={() => void handleInstall()}
            disabled={busy !== 'idle'}
            className="w-full min-h-[52px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] font-bold text-sm flex items-center justify-center gap-2 hover:bg-[var(--accent-hover)] disabled:opacity-60 active:scale-[0.98] transition-all"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            {busy === 'downloading'
              ? `Downloading… ${percent}%`
              : `Download and install ${manifest.versionName}`}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void handleCheck()}
            disabled={busy !== 'idle'}
            className="w-full min-h-[52px] px-4 rounded-xl bg-[var(--surface-elevated)] border-2 border-[var(--border-strong)] text-[var(--fg)] font-bold text-sm flex items-center justify-center gap-2 hover:border-[var(--accent)] disabled:opacity-60 active:scale-[0.98] transition-all"
          >
            <RefreshCw
              className={`w-4 h-4 text-[var(--accent)] ${busy === 'checking' ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {busy === 'checking' ? 'Checking for updates…' : 'Check for Updates'}
          </button>
        )}
      </div>

      {status && (
        <p className="text-xs font-medium text-[var(--accent)]" role="status" aria-live="polite">
          {status}
        </p>
      )}

      {manifest && manifest.changelog && (
        <div className="p-3 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border)]">
          <p className="text-xs font-bold text-[var(--fg)] mb-1">What is new</p>
          <p className="text-xs text-[var(--fg-muted)] leading-relaxed">{manifest.changelog}</p>
        </div>
      )}
    </div>
  );
}

function WebUpdateSection({
  needRefresh,
  offlineReady,
  checkingUpdate,
  updateStatusMessage,
  onCheckForUpdates,
  onApplyUpdate,
}: PWAUpdateAndInstallSectionProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  return (
    <div className="space-y-3">
      <p className="text-sm text-[var(--fg-muted)]">
        Install Blind Nav on your home screen and receive future updates directly inside the app — no
        app store download required.
      </p>

      <div className="grid grid-cols-1 gap-2.5">
        {needRefresh ? (
          <button
            type="button"
            onClick={onApplyUpdate}
            className="w-full min-h-[52px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] font-bold text-sm flex items-center justify-center gap-2 hover:bg-[var(--accent-hover)] active:scale-[0.98] transition-all"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            Install Available Update Now
          </button>
        ) : (
          <button
            type="button"
            onClick={onCheckForUpdates}
            disabled={checkingUpdate}
            className="w-full min-h-[52px] px-4 rounded-xl bg-[var(--surface-elevated)] border-2 border-[var(--border-strong)] text-[var(--fg)] font-bold text-sm flex items-center justify-center gap-2 hover:border-[var(--accent)] disabled:opacity-60 active:scale-[0.98] transition-all"
          >
            <RefreshCw
              className={`w-4 h-4 text-[var(--accent)] ${checkingUpdate ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {checkingUpdate ? 'Checking for updates…' : 'Check for Updates'}
          </button>
        )}

        {!isInstalled && isInstallable && (
          <button
            type="button"
            onClick={() => void install()}
            className="w-full min-h-[52px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] font-bold text-sm flex items-center justify-center gap-2 hover:bg-[var(--accent-hover)] active:scale-[0.98] transition-all"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            Install Blind Nav on Device
          </button>
        )}

        {!isInstalled && !isInstallable && isIOS && (
          <button
            type="button"
            onClick={() => setShowIOSGuide((v) => !v)}
            aria-expanded={showIOSGuide}
            className="w-full min-h-[52px] px-4 rounded-xl bg-[var(--surface-elevated)] border-2 border-[var(--accent)] text-[var(--fg)] font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
          >
            <Share2 className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
            How to Install on iPhone / iPad
          </button>
        )}

        {!isNativeApp() && (
          <a
            href={APK_DOWNLOAD_PAGE}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[48px] px-4 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border)] text-[var(--fg)] font-bold text-sm flex items-center justify-center gap-2 hover:border-[var(--accent)] transition-colors"
          >
            <Download className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
            Get the Android app
          </a>
        )}

        {isInstalled && (
          <div className="p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--success)] font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            Installed as an app on this device
          </div>
        )}
      </div>

      {showIOSGuide && (
        <div className="p-4 rounded-xl bg-[var(--surface-elevated)] border-2 border-[var(--border-strong)] text-sm text-[var(--fg)] space-y-1.5">
          <p className="font-bold">Install on iOS Safari:</p>
          <p className="text-[var(--fg-muted)]">
            1. Tap the <strong className="text-[var(--fg)]">Share</strong> button in Safari.
          </p>
          <p className="text-[var(--fg-muted)]">
            2. Scroll down and tap <strong className="text-[var(--fg)]">Add to Home Screen</strong>.
          </p>
        </div>
      )}

      {updateStatusMessage && (
        <p className="text-xs font-medium text-[var(--accent)]" role="status" aria-live="polite">
          {updateStatusMessage}
        </p>
      )}
      {!updateStatusMessage && offlineReady && (
        <p className="text-xs text-[var(--fg-muted)]" role="status">
          Ready for fast launches and offline interface access.
        </p>
      )}
    </div>
  );
}
