import { kvSet } from '@/lib/localdb';
import { DEFAULT_PARAMS, type IndParams } from './indicators';

export type ChartType = 'candles' | 'hollow' | 'bars' | 'line' | 'area' | 'ha' | 'step' | 'markers' | 'hlc' | 'baseline' | 'columns' | 'highlow' | 'volume';
export const CHART_TYPES: { k: ChartType; label: string }[] = [
  { k: 'candles', label: 'Candles' }, { k: 'hollow', label: 'Hollow' }, { k: 'bars', label: 'Bars' },
  { k: 'line', label: 'Line' }, { k: 'area', label: 'Area' }, { k: 'ha', label: 'Heikin Ashi' },
  { k: 'volume', label: 'Volume candles' }, { k: 'markers', label: 'Line with markers' }, { k: 'step', label: 'Step line' },
  { k: 'hlc', label: 'HLC area' }, { k: 'baseline', label: 'Baseline' }, { k: 'columns', label: 'Columns' }, { k: 'highlow', label: 'High-low' },
];

export interface ChartSettings {
  type: ChartType; log: boolean; pct: boolean; autoScale: boolean; grid: boolean;
  upColor: string; dnColor: string;
  show: { ema: boolean; ma: boolean; vwap: boolean; bb: boolean; vol: boolean; rsi: boolean; macd: boolean; st: boolean; stoch: boolean; vp: boolean; pdl: boolean; sr: boolean; cross: boolean; signal: boolean; model: boolean };
  p: IndParams;
  overlay: { positions: boolean; zones: boolean; liq: boolean; markers: boolean; priceLine: boolean; countdown: boolean; legend: boolean; alerts: boolean };
  panel: boolean;     // controls panel visible
  tools: boolean;     // drawing toolbar visible
}

export const DEFAULT_SETTINGS: ChartSettings = {
  type: 'candles', log: false, pct: false, autoScale: true, grid: true, upColor: '#26a69a', dnColor: '#ef5350',
  show: { ema: true, ma: true, vwap: false, bb: false, vol: true, rsi: true, macd: false, st: false, stoch: false, vp: false, pdl: false, sr: false, cross: false, signal: false, model: false },
  p: DEFAULT_PARAMS,
  overlay: { positions: true, zones: true, liq: true, markers: true, priceLine: true, countdown: true, legend: true, alerts: true },
  panel: false, tools: true,
};

type Show = ChartSettings['show'];
const OFF: Show = { signal: false, model: false, ema: false, ma: false, vwap: false, bb: false, vol: true, rsi: false, macd: false, st: false, stoch: false, vp: false, pdl: false, sr: false, cross: false };
export const PRESETS: { k: string; label: string; show: Show }[] = [
  { k: 'default',  label: 'Default',  show: DEFAULT_SETTINGS.show },
  { k: 'clean',    label: 'Clean',    show: OFF },
  { k: 'trend',    label: 'Trend',    show: { ...OFF, ema: true, ma: true, st: true, cross: true } },
  { k: 'momentum', label: 'Momentum', show: { ...OFF, ema: true, rsi: true, macd: true, stoch: true } },
  { k: 'levels',   label: 'Levels',   show: { ...OFF, vwap: true, vp: true, pdl: true, sr: true } },
];

const KEY = 'papertrader.settings.v1';
export function loadSettings(): ChartSettings {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) ?? localStorage.getItem(KEY) ?? 'null');   // this window's own copy first
    if (s) return { ...DEFAULT_SETTINGS, ...s, show: { ...DEFAULT_SETTINGS.show, ...s.show }, p: { ...DEFAULT_PARAMS, ...s.p }, overlay: { ...DEFAULT_SETTINGS.overlay, ...s.overlay } };
  } catch { /* ignore */ }
  return DEFAULT_SETTINGS;
}
export function saveSettings(s: ChartSettings) {
  const v = JSON.stringify(s);   // session copy: this window only. Local copy: what a new window starts from.
  try { sessionStorage.setItem(KEY, v); kvSet(KEY, v); } catch { /* ignore */ }
}
