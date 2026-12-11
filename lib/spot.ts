import { SPOT_COINS } from './config';

/** Spot prices for the investment portfolio (Coinbase public REST, polled). Falls back to simulated prices offline. */
export class SpotPrices {
  prices: Record<string, number> = {};
  source: 'connecting' | 'live' | 'demo' = 'connecting';
  version = 0;
  private watchers = new Set<() => void>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private started = false;

  subscribe = (fn: () => void) => { this.watchers.add(fn); return () => { this.watchers.delete(fn); }; };
  getVersion = () => this.version;
  private emit() { this.version++; this.watchers.forEach(w => w()); }

  private async poll() {
    const res = await Promise.allSettled(SPOT_COINS.map(async c => {
      const r = await fetch(`https://api.exchange.coinbase.com/products/${c.coinbase}/ticker`);
      const j = await r.json();
      const p = +j.price; if (!(p > 0)) throw new Error('bad');
      return [c.sym, p] as const;
    }));
    let ok = 0;
    for (const r of res) if (r.status === 'fulfilled') { this.prices[r.value[0]] = r.value[1]; ok++; }
    if (ok) this.source = 'live';
    else if (this.source !== 'live') this.simulate();
    this.emit();
  }
  private simulate() {
    this.source = 'demo';
    for (const c of SPOT_COINS) {
      const prev = this.prices[c.sym] ?? c.demoBase * (1 - 0.02 * Math.random());
      this.prices[c.sym] = prev * (1 + (Math.random() - 0.5) * 0.0016);
    }
  }
  start() {
    if (this.started) return; this.started = true;
    this.poll();
    this.timer = setInterval(() => { if (this.source === 'demo') { this.simulate(); this.emit(); this.poll(); } else this.poll(); }, 4000);
  }
  stop() { clearInterval(this.timer); this.started = false; }
}
