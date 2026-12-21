export type SoundEffect =
  | 'tap'
  | 'toggleOn'
  | 'toggleOff'
  | 'confirm'
  | 'routeReady'
  | 'turnLeft'
  | 'turnRight'
  | 'straight'
  | 'turnSoon'
  | 'turnNow'
  | 'offRoute'
  | 'arrived'
  | 'listeningStart'
  | 'listeningStop'
  | 'gpsLock'
  | 'error'
  | 'beacon';

export interface PlaySoundOptions {
  /** Master enabled flag */
  enabled?: boolean;
  /** 0.0 to 1.0 volume multiplier */
  volume?: number;
  /** Stereo pan from -1 (full left) to +1 (full right), 0 = center */
  pan?: number;
  /** Relative angle in degrees (0 = straight ahead, -90/270 = left, 90 = right, 180 = behind) for beacon timbre */
  relativeAngleDeg?: number;
}

let sharedCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx) {
    try {
      sharedCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

function createOutputChain(ctx: AudioContext, pan: number, volume: number): AudioNode {
  const master = ctx.createGain();
  master.gain.value = Math.max(0, Math.min(1, volume));
  master.connect(ctx.destination);

  if (typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    panner.connect(master);
    return panner;
  }
  return master;
}

function playNote(
  ctx: AudioContext,
  dest: AudioNode,
  opts: {
    freq: number;
    endFreq?: number;
    start: number;
    duration: number;
    peak: number;
    type?: OscillatorType;
  }
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const t0 = ctx.currentTime + opts.start;
  osc.type = opts.type ?? 'sine';
  osc.frequency.setValueAtTime(opts.freq, t0);
  if (opts.endFreq && opts.endFreq !== opts.freq) {
    osc.frequency.exponentialRampToValueAtTime(opts.endFreq, t0 + opts.duration);
  }
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, opts.peak), t0 + Math.min(0.018, opts.duration * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.duration);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(t0);
  osc.stop(t0 + opts.duration + 0.04);
}

/** Converts a relative bearing (0 = ahead, 90 = right, 270 = left) into stereo pan [-1, 1] */
export function bearingToStereoPan(relativeAngleDeg: number): number {
  const rad = (relativeAngleDeg * Math.PI) / 180;
  return Math.max(-1, Math.min(1, Math.sin(rad)));
}

/** Converts maneuver strings like TURN_LEFT / TURN_SLIGHT_RIGHT to stereo pan */
export function maneuverToPan(maneuver: string): number {
  const m = (maneuver || '').toUpperCase();
  if (m.includes('SHARP_LEFT') || m.includes('UTURN_LEFT')) return -0.95;
  if (m.includes('SLIGHT_LEFT')) return -0.5;
  if (m.includes('LEFT')) return -0.8;
  if (m.includes('SHARP_RIGHT') || m.includes('UTURN_RIGHT')) return 0.95;
  if (m.includes('SLIGHT_RIGHT')) return 0.5;
  if (m.includes('RIGHT')) return 0.8;
  return 0;
}

export function playSound(effect: SoundEffect, options: PlaySoundOptions = {}): void {
  if (options.enabled === false) return;
  const ctx = getCtx();
  if (!ctx) return;
  const volume = options.volume ?? 0.8;
  if (volume <= 0.01) return;

  try {
    let pan = options.pan ?? 0;
    if (effect === 'turnLeft') pan = options.pan ?? -0.85;
    if (effect === 'turnRight') pan = options.pan ?? 0.85;
    if (effect === 'beacon' && typeof options.relativeAngleDeg === 'number') {
      pan = bearingToStereoPan(options.relativeAngleDeg);
    }

    const out = createOutputChain(ctx, pan, volume);

    switch (effect) {
      case 'tap':
        playNote(ctx, out, { freq: 620, endFreq: 480, start: 0, duration: 0.045, peak: 0.06, type: 'triangle' });
        break;

      case 'toggleOn':
        playNote(ctx, out, { freq: 440, start: 0, duration: 0.07, peak: 0.09, type: 'sine' });
        playNote(ctx, out, { freq: 660, start: 0.055, duration: 0.11, peak: 0.09, type: 'sine' });
        break;

      case 'toggleOff':
        playNote(ctx, out, { freq: 520, start: 0, duration: 0.07, peak: 0.08, type: 'sine' });
        playNote(ctx, out, { freq: 340, start: 0.055, duration: 0.11, peak: 0.07, type: 'sine' });
        break;

      case 'confirm':
        playNote(ctx, out, { freq: 523.25, start: 0, duration: 0.1, peak: 0.1, type: 'triangle' });
        playNote(ctx, out, { freq: 659.25, start: 0.08, duration: 0.16, peak: 0.1, type: 'sine' });
        break;

      case 'routeReady':
        playNote(ctx, out, { freq: 392.0, start: 0, duration: 0.12, peak: 0.1, type: 'triangle' });
        playNote(ctx, out, { freq: 493.88, start: 0.09, duration: 0.13, peak: 0.1, type: 'triangle' });
        playNote(ctx, out, { freq: 659.25, start: 0.18, duration: 0.24, peak: 0.12, type: 'sine' });
        break;

      case 'turnLeft':
        playNote(ctx, out, { freq: 587.33, start: 0, duration: 0.11, peak: 0.14, type: 'triangle' });
        playNote(ctx, out, { freq: 440.0, start: 0.11, duration: 0.18, peak: 0.14, type: 'sine' });
        break;

      case 'turnRight':
        playNote(ctx, out, { freq: 493.88, start: 0, duration: 0.11, peak: 0.14, type: 'triangle' });
        playNote(ctx, out, { freq: 739.99, start: 0.11, duration: 0.18, peak: 0.14, type: 'sine' });
        break;

      case 'straight':
        playNote(ctx, out, { freq: 523.25, start: 0, duration: 0.14, peak: 0.11, type: 'sine' });
        playNote(ctx, out, { freq: 523.25, start: 0.12, duration: 0.12, peak: 0.08, type: 'sine' });
        break;

      case 'turnSoon':
        // Double bell shimmer, stereo-panned toward upcoming turn
        playNote(ctx, out, { freq: 659.25, start: 0, duration: 0.16, peak: 0.12, type: 'sine' });
        playNote(ctx, out, { freq: 1318.5, start: 0, duration: 0.09, peak: 0.04, type: 'sine' });
        playNote(ctx, out, { freq: 659.25, start: 0.2, duration: 0.18, peak: 0.12, type: 'sine' });
        playNote(ctx, out, { freq: 1318.5, start: 0.2, duration: 0.1, peak: 0.04, type: 'sine' });
        break;

      case 'turnNow':
        // Crisp bright alert chord, stereo-panned
        playNote(ctx, out, { freq: 783.99, start: 0, duration: 0.14, peak: 0.16, type: 'triangle' });
        playNote(ctx, out, { freq: 1046.5, start: 0.11, duration: 0.26, peak: 0.16, type: 'sine' });
        playNote(ctx, out, { freq: 1567.98, start: 0.11, duration: 0.18, peak: 0.06, type: 'sine' });
        break;

      case 'offRoute':
        // Distinct low descending double-pulse warning (unmistakable yet calm)
        playNote(ctx, out, { freq: 349.23, endFreq: 277.18, start: 0, duration: 0.2, peak: 0.18, type: 'triangle' });
        playNote(ctx, out, { freq: 293.66, endFreq: 220.0, start: 0.24, duration: 0.28, peak: 0.18, type: 'triangle' });
        break;

      case 'arrived':
        // Warm celebratory four-note arrival chime
        playNote(ctx, out, { freq: 523.25, start: 0, duration: 0.14, peak: 0.14, type: 'sine' });
        playNote(ctx, out, { freq: 659.25, start: 0.11, duration: 0.14, peak: 0.14, type: 'sine' });
        playNote(ctx, out, { freq: 783.99, start: 0.22, duration: 0.16, peak: 0.14, type: 'sine' });
        playNote(ctx, out, { freq: 1046.5, start: 0.34, duration: 0.42, peak: 0.16, type: 'sine' });
        break;

      case 'listeningStart':
        playNote(ctx, out, { freq: 587.33, endFreq: 880, start: 0, duration: 0.14, peak: 0.12, type: 'sine' });
        break;

      case 'listeningStop':
        playNote(ctx, out, { freq: 783.99, endFreq: 493.88, start: 0, duration: 0.13, peak: 0.1, type: 'sine' });
        break;

      case 'gpsLock':
        playNote(ctx, out, { freq: 880, start: 0, duration: 0.08, peak: 0.07, type: 'sine' });
        playNote(ctx, out, { freq: 1174.66, start: 0.07, duration: 0.18, peak: 0.07, type: 'sine' });
        break;

      case 'error':
        playNote(ctx, out, { freq: 240, start: 0, duration: 0.09, peak: 0.12, type: 'sawtooth' });
        playNote(ctx, out, { freq: 196, start: 0.12, duration: 0.14, peak: 0.12, type: 'sawtooth' });
        break;

      case 'beacon': {
        // Soundscape-inspired acoustic beacon: brighter & double-tick when facing target (12 o'clock)
        const angle = ((options.relativeAngleDeg ?? 0) % 360 + 360) % 360;
        const onTarget = angle <= 25 || angle >= 335;
        const behind = angle > 125 && angle < 235;
        if (onTarget) {
          playNote(ctx, out, { freq: 784, start: 0, duration: 0.07, peak: 0.1, type: 'triangle' });
          playNote(ctx, out, { freq: 1174.66, start: 0.075, duration: 0.12, peak: 0.09, type: 'sine' });
        } else if (behind) {
          playNote(ctx, out, { freq: 320, start: 0, duration: 0.09, peak: 0.07, type: 'sine' });
        } else {
          playNote(ctx, out, { freq: 560, start: 0, duration: 0.08, peak: 0.09, type: 'sine' });
        }
        break;
      }
    }
  } catch {
    // AudioContext may require a user gesture before first unlock
  }
}

export const SOUND_GUIDE_ITEMS: Array<{
  effect: SoundEffect;
  label: string;
  description: string;
}> = [
  { effect: 'turnLeft', label: 'Turn Left (Left Ear)', description: 'Soft descending chime panned left' },
  { effect: 'turnRight', label: 'Turn Right (Right Ear)', description: 'Bright ascending chime panned right' },
  { effect: 'turnSoon', label: 'Turn Approaching', description: 'Gentle double bell before a turn' },
  { effect: 'turnNow', label: 'Turn Now', description: 'Crisp alert chord at the intersection' },
  { effect: 'offRoute', label: 'Off Route Warning', description: 'Low descending double pulse' },
  { effect: 'arrived', label: 'Arrived', description: 'Four-note uplifting chime' },
  { effect: 'gpsLock', label: 'GPS Acquired', description: 'Soft radar ping on signal lock' },
  { effect: 'beacon', label: 'Spatial Beacon', description: 'Directional ping straight ahead' },
];
