import { useState } from 'react';
import { CheckCircle2, Download, RefreshCw, Share2, WifiOff } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const APP_VERSION = '1.2.0';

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
      <span>Offline mode — app interface is cached. Live GPS maps require internet.</span>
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

export function PWAUpdateAndInstallSection({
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

      <p className="text-sm text-[var(--fg-muted)]">
        Install Blind Nav on your home screen and receive future updates directly inside the app — no app store download required.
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
    </section>
  );
}
