// Trained models, one per coin and timeframe, kept for the session. The panel and the chart both read it.
import type { FutSym, Tf } from './config';
import { loadHistory } from './history';
import { computeAll, DEFAULT_PARAMS } from './indicators';
import { train, type Model } from './model';
import { analyse, type Stats } from './signal';

export type Entry =
  | { state: 'loading'; n: number }
  | { state: 'error'; message: string }
  | { state: 'ready'; model: Model; rules: Stats; source: string; candles: number };

const entries = new Map<string, Entry>(), subs = new Set<() => void>();
let version = 0;
const put = (key: string, e: Entry) => { entries.set(key, e); version++; subs.forEach(f => f()); };

export const modelStore = {
  subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; },
  version: () => version,
  get: (sym: string, tf: string) => entries.get(`${sym}|${tf}`),
  async run(fs: FutSym, tf: Tf) {
    const key = `${fs.sym}|${tf.k}`;
    if (entries.get(key)?.state === 'loading') return;
    put(key, { state: 'loading', n: 0 });
    try {
      const { candles, source } = await loadHistory(fs, tf, n => put(key, { state: 'loading', n }));
      await new Promise(r => setTimeout(r, 30));   // let the progress text paint before the fit blocks the page
      const model = train(candles), rules = analyse(candles, computeAll(candles, tf.sec, DEFAULT_PARAMS)).stats;
      put(key, { state: 'ready', model, rules, source, candles: candles.length });
    } catch (e) { put(key, { state: 'error', message: e instanceof Error ? e.message : 'failed' }); }
  },
};
