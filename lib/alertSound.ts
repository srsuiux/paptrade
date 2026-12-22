import { kvSet } from '@/lib/localdb';
// Alert sounds, made with the Web Audio API (no audio files). Browsers only allow sound after the user has clicked something.
export type SoundKind = 'chime' | 'bell' | 'beep' | 'siren';
export const SOUNDS: { k: SoundKind; label: string }[] = [
  { k: 'chime', label: 'Chime' }, { k: 'bell', label: 'Bell' }, { k: 'beep', label: 'Beeps' }, { k: 'siren', label: 'Siren' },
];
export interface SoundPrefs { on: boolean; kind: SoundKind; vol: number }
const KEY = 'papertrader.alertsound';
const DEFAULT: SoundPrefs = { on: true, kind: 'chime', vol: 0.6 };

export function loadSound(): SoundPrefs {
  try { return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return DEFAULT; }
}
export function saveSound(p: SoundPrefs) { try { kvSet(KEY, JSON.stringify(p)); } catch { /* ignore */ } }

let ctx: AudioContext | null = null;
const audio = () => {
  if (!ctx) { const AC = window.AudioContext ?? (window as any).webkitAudioContext; if (!AC) return null; ctx = new AC(); }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
};
/** Call once: the first click anywhere unlocks audio so a later alert can make a sound. */
export function unlockAudio() {
  const go = () => { audio(); window.removeEventListener('pointerdown', go); window.removeEventListener('keydown', go); };
  window.addEventListener('pointerdown', go); window.addEventListener('keydown', go);
}

function tone(c: AudioContext, type: OscillatorType, f0: number, f1: number, t0: number, dur: number, peak: number) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t0); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t0 + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}

export function playSound(kind: SoundKind, vol: number) {
  const c = audio(); if (!c) return;
  const t = c.currentTime + 0.02, v = Math.max(0, Math.min(1, vol)) * 0.35;
  if (kind === 'chime') { tone(c, 'sine', 880, 880, t, 0.5, v); tone(c, 'sine', 1320, 1320, t + 0.16, 0.8, v); }
  else if (kind === 'bell') { [1, 2.4, 3.9].forEach((m, i) => tone(c, 'sine', 523 * m, 523 * m, t, 1.6 / (i + 1), v / (i + 1))); }
  else if (kind === 'beep') { for (let i = 0; i < 3; i++) tone(c, 'square', 1000, 1000, t + i * 0.22, 0.12, v * 0.5); }
  else { for (let i = 0; i < 2; i++) { tone(c, 'sawtooth', 600, 1200, t + i * 0.5, 0.45, v * 0.5); } }
}
export const playAlert = () => { const p = loadSound(); if (p.on) playSound(p.kind, p.vol); };
