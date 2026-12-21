import { type FormEvent, useState } from 'react';
import { Navigation, Play, Plus, Trash2, Volume2 } from 'lucide-react';
import type { AccessibilitySettings, DistanceUnit, GpsState, SavedPlace } from '../types';
import { formatDistance, haversineMeters } from '../utils/geo';
import { SOUND_GUIDE_ITEMS, playSound, type SoundEffect } from '../utils/soundEngine';
import { PWAUpdateAndInstallSection } from './PWAControls';

interface PlacesSettingsPanelProps {
  gps: GpsState;
  savedPlaces: SavedPlace[];
  settings: AccessibilitySettings;
  pwaNeedRefresh: boolean;
  pwaOfflineReady: boolean;
  pwaCheckingUpdate: boolean;
  pwaUpdateStatus: string | null;
  onCheckForUpdates: () => void;
  onApplyUpdate: () => void;
  onAddCurrentLocation: (label: string) => void;
  onNavigateSaved: (place: SavedPlace) => void;
  onDeleteSaved: (id: string) => void;
  onUpdateSettings: (patch: Partial<AccessibilitySettings>) => void;
  onTestAudio: () => void;
}

const RATE_OPTIONS = [0.8, 1.0, 1.2, 1.4] as const;

export function PlacesSettingsPanel({
  gps,
  savedPlaces,
  settings,
  pwaNeedRefresh,
  pwaOfflineReady,
  pwaCheckingUpdate,
  pwaUpdateStatus,
  onCheckForUpdates,
  onApplyUpdate,
  onAddCurrentLocation,
  onNavigateSaved,
  onDeleteSaved,
  onUpdateSettings,
  onTestAudio,
}: PlacesSettingsPanelProps) {
  const [labelInput, setLabelInput] = useState('');

  const handleSaveCurrent = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = labelInput.trim();
    if (!cleaned || !gps.position) return;
    onAddCurrentLocation(cleaned);
    setLabelInput('');
  };

  const handlePreviewSound = (effect: SoundEffect) => {
    playSound(effect, {
      enabled: true,
      volume: settings.soundVolume,
      relativeAngleDeg: effect === 'beacon' ? 0 : undefined,
    });
  };

  return (
    <div className="space-y-7">
      {/* Saved Places Section */}
      <section aria-label="Saved favorite places" className="space-y-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--fg)]">Saved Places</h1>
          <p className="mt-1 text-sm text-[var(--fg-muted)]">
            Store frequent spots like Home, Work, or your clinic for one-tap walking directions.
          </p>
        </div>

        <form onSubmit={handleSaveCurrent} className="flex items-center gap-2">
          <input
            type="text"
            value={labelInput}
            onChange={(e) => setLabelInput(e.target.value)}
            placeholder="Save current GPS as (e.g. Home)"
            aria-label="Label for current GPS location"
            maxLength={50}
            className="flex-1 min-h-[50px] px-3.5 text-sm bg-[var(--surface-elevated)] text-[var(--fg)] border-2 border-[var(--border)] rounded-xl placeholder:text-[var(--fg-muted)]/70 focus:border-[var(--accent)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!labelInput.trim() || !gps.position}
            className="min-h-[50px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] font-bold text-sm inline-flex items-center gap-1.5 disabled:opacity-40 active:scale-[0.98] transition-all whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Save
          </button>
        </form>

        {savedPlaces.length === 0 ? (
          <p className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm text-[var(--fg-muted)]">
            No saved places yet. Save your current GPS location above or tap Save Destination while navigating.
          </p>
        ) : (
          <ul className="space-y-2">
            {savedPlaces.map((place) => {
              const dist = gps.position
                ? formatDistance(haversineMeters(gps.position, place.location), settings.units)
                : null;
              return (
                <li
                  key={place.id}
                  className="p-3.5 rounded-2xl bg-[var(--surface-elevated)] border-2 border-[var(--border)] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-base font-bold text-[var(--fg)] truncate">{place.label}</div>
                    <div className="text-xs text-[var(--fg-muted)] truncate">
                      {place.name}
                      {dist ? ` · ${dist}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onNavigateSaved(place)}
                      aria-label={`Navigate to ${place.label}`}
                      className="min-h-[44px] px-3 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-bold inline-flex items-center gap-1 active:scale-[0.97] transition-all"
                    >
                      <Navigation className="w-4 h-4" aria-hidden="true" />
                      Go
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSaved(place.id)}
                      aria-label={`Delete ${place.label}`}
                      className="min-h-[44px] min-w-[44px] rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[var(--danger)] flex items-center justify-center hover:bg-[var(--danger-bg)] transition-colors"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Sound Effects & Spatial Audio Settings */}
      <section aria-label="Sound effects and voice settings" className="pt-5 border-t-2 border-[var(--border)] space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xl font-bold text-[var(--fg)]">Audio &amp; Accessibility</h2>
          <button
            type="button"
            onClick={onTestAudio}
            className="min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-elevated)] border-2 border-[var(--border-strong)] text-xs font-bold text-[var(--fg)] inline-flex items-center gap-1.5 active:scale-[0.97] transition-all whitespace-nowrap"
          >
            <Volume2 className="w-4 h-4" aria-hidden="true" />
            Test Voice
          </button>
        </div>

        {/* Master Sound Effects Volume */}
        <div className="p-4 rounded-2xl bg-[var(--surface-elevated)] border-2 border-[var(--border)] space-y-2.5">
          <div className="flex items-center justify-between text-sm">
            <label htmlFor="sound-volume-slider" className="font-bold text-[var(--fg)]">
              Sound effects volume
            </label>
            <span className="font-mono-num font-bold text-[var(--accent)]">
              {Math.round(settings.soundVolume * 100)}%
            </span>
          </div>
          <input
            id="sound-volume-slider"
            type="range"
            min={0.2}
            max={1}
            step={0.05}
            value={settings.soundVolume}
            onChange={(e) => onUpdateSettings({ soundVolume: Number(e.target.value) })}
            className="w-full h-3 accent-[var(--accent)] cursor-pointer"
          />
        </div>

        {/* Binary Sound & Accessibility Toggles */}
        <div className="space-y-2">
          {[
            { key: 'autoSpeak' as const, label: 'Auto-speak turn instructions' },
            { key: 'audioChimes' as const, label: 'Directional turn & alert chimes' },
            { key: 'audioBeacon' as const, label: 'Spatial audio beacon while walking' },
            { key: 'uiSounds' as const, label: 'Subtle button & tab click sounds' },
            { key: 'haptics' as const, label: 'Haptic vibration feedback' },
          ].map((item) => {
            const on = settings[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  playSound(on ? 'toggleOff' : 'toggleOn', {
                    enabled: true,
                    volume: settings.soundVolume,
                  });
                  onUpdateSettings({ [item.key]: !on });
                }}
                aria-pressed={on}
                className="w-full min-h-[52px] px-4 rounded-xl bg-[var(--surface-elevated)] border-2 border-[var(--border)] hover:border-[var(--border-strong)] flex items-center justify-between gap-3 text-left transition-colors"
              >
                <span className="text-sm font-bold text-[var(--fg)]">{item.label}</span>
                <span
                  className={`font-mono-num text-sm font-bold ${
                    on ? 'text-[var(--success)]' : 'text-[var(--fg-muted)]'
                  }`}
                >
                  {on ? 'ON' : 'OFF'}
                </span>
              </button>
            );
          })}
        </div>

        {/* Interactive Sound Guide (Learn Each Earcon) */}
        <div className="space-y-2.5 pt-2">
          <h3 className="text-base font-bold text-[var(--fg)]">Sound Guide</h3>
          <p className="text-xs text-[var(--fg-muted)]">
            Tap any cue to preview its stereo sound effect (headphones recommended for left/right panning).
          </p>
          <div className="grid grid-cols-1 gap-2">
            {SOUND_GUIDE_ITEMS.map((item) => (
              <button
                key={item.effect}
                type="button"
                onClick={() => handlePreviewSound(item.effect)}
                className="w-full min-h-[50px] px-3.5 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--accent)] active:scale-[0.99] flex items-center justify-between gap-3 text-left transition-all"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[var(--fg)]">{item.label}</div>
                  <div className="text-xs text-[var(--fg-muted)]">{item.description}</div>
                </div>
                <Play className="w-4 h-4 text-[var(--accent)] shrink-0 fill-current" aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>

        {/* Display Contrast Theme */}
        <div className="space-y-1.5 pt-2">
          <span className="block text-sm font-bold text-[var(--fg)]">Contrast theme</span>
          <div className="grid grid-cols-2 gap-2">
            {(['dark', 'light'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onUpdateSettings({ theme: mode })}
                aria-pressed={settings.theme === mode}
                className={`min-h-[48px] rounded-xl border-2 text-sm font-bold transition-colors ${
                  settings.theme === mode
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                    : 'bg-[var(--surface)] text-[var(--fg)] border-[var(--border)]'
                }`}
              >
                {mode === 'dark' ? 'High-Contrast Dark' : 'Daylight Light'}
              </button>
            ))}
          </div>
        </div>

        {/* Units */}
        <div className="space-y-1.5">
          <span className="block text-sm font-bold text-[var(--fg)]">Distance units</span>
          <div className="grid grid-cols-2 gap-2">
            {([['metric', 'Meters / km'], ['imperial', 'Feet / mi']] as [DistanceUnit, string][]).map(
              ([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => onUpdateSettings({ units: val })}
                  aria-pressed={settings.units === val}
                  className={`min-h-[48px] rounded-xl border-2 text-sm font-bold transition-colors ${
                    settings.units === val
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                      : 'bg-[var(--surface)] text-[var(--fg)] border-[var(--border)]'
                  }`}
                >
                  {label}
                </button>
              )
            )}
          </div>
        </div>

        {/* Speech Rate */}
        <div className="space-y-1.5">
          <span className="block text-sm font-bold text-[var(--fg)]">Speech speed</span>
          <div className="grid grid-cols-4 gap-2">
            {RATE_OPTIONS.map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => onUpdateSettings({ speechRate: rate })}
                aria-pressed={settings.speechRate === rate}
                className={`min-h-[48px] rounded-xl border-2 text-sm font-mono-num font-bold transition-colors ${
                  settings.speechRate === rate
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                    : 'bg-[var(--surface)] text-[var(--fg)] border-[var(--border)]'
                }`}
              >
                {rate.toFixed(1)}x
              </button>
            ))}
          </div>
        </div>

        {/* Verbosity */}
        <div className="space-y-1.5">
          <span className="block text-sm font-bold text-[var(--fg)]">Voice detail level</span>
          <div className="grid grid-cols-2 gap-2">
            {(['concise', 'detailed'] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => onUpdateSettings({ verbosity: v })}
                aria-pressed={settings.verbosity === v}
                className={`min-h-[48px] rounded-xl border-2 text-sm font-bold transition-colors ${
                  settings.verbosity === v
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                    : 'bg-[var(--surface)] text-[var(--fg)] border-[var(--border)]'
                }`}
              >
                {v === 'concise' ? 'Concise' : 'Detailed + Clock'}
              </button>
            ))}
          </div>
        </div>
      </section>

      <PWAUpdateAndInstallSection
        needRefresh={pwaNeedRefresh}
        offlineReady={pwaOfflineReady}
        checkingUpdate={pwaCheckingUpdate}
        updateStatusMessage={pwaUpdateStatus}
        onCheckForUpdates={onCheckForUpdates}
        onApplyUpdate={onApplyUpdate}
      />
    </div>
  );
}
