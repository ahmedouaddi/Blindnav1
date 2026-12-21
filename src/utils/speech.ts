import { playSound } from './soundEngine';

export type ChimeKind = 'confirm' | 'turnSoon' | 'turnNow' | 'offRoute' | 'arrived' | 'listening';

export function playChime(kind: ChimeKind, enabled: boolean, volume = 0.8, pan = 0): void {
  if (!enabled) return;
  const map = {
    confirm: 'confirm',
    turnSoon: 'turnSoon',
    turnNow: 'turnNow',
    offRoute: 'offRoute',
    arrived: 'arrived',
    listening: 'listeningStart',
  } as const;
  playSound(map[kind], { enabled, volume, pan });
}

export function triggerHaptic(pattern: number | number[], enabled: boolean): void {
  if (!enabled || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // Ignore unsupported platforms
  }
}

export function stopSpeaking(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore
  }
}

export function speakText(
  text: string,
  options: { rate?: number; interrupt?: boolean } = {}
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const cleaned = text.trim();
  if (!cleaned) return;
  try {
    if (options.interrupt !== false) {
      window.speechSynthesis.cancel();
    }
    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.rate = Math.max(0.7, Math.min(1.6, options.rate ?? 1.0));
    utterance.lang = 'en-US';
    window.speechSynthesis.speak(utterance);
  } catch {
    // Speech synthesis unavailable
  }
}

export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

export function createSpeechRecognition(): SpeechRecognitionLike | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
  if (!Ctor) return null;
  try {
    const rec = new Ctor();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    return rec;
  } catch {
    return null;
  }
}
