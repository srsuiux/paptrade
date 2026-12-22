// Odds for the game's YES/NO contracts, in three steps.
//   1. A fair chance that the price ends above a line (or inside a band) after t seconds.
//      Volatility blends the slow estimate (hours of candles) with the fast one (the last 90 seconds), because quiet and wild spells cluster.
//      Momentum adds a small drift, heavily shrunk: recent moves only carry on a little, and the tilt is capped at 0.3 standard moves.
//   2. A quoted price: the fair chance in cents plus a small spread, so YES and NO together cost a little over 100¢, as in a real order book.
//      The spread is widest on a coin flip and narrowest when the outcome is nearly settled.
//   3. The multiplier a winning contract pays: 100 ÷ price. A 96¢ contract pays 1.04x, a 20¢ one pays 5x.
// A toy model for a game. It is not a forecast and not advice.
import type { Pt } from './gameFeed';

/** What a question asks: ends above `lo` (up/down: above the price when you buy, lo = null), or ends between `lo` and `hi`. */
export interface Line { kind: 'updown' | 'strike' | 'range'; lo: number | null; hi: number | null }
export interface Model { sig: number; mu: number; mom: number }   // sig: per square-root second; mu: log drift per second; mom: the last 30 s move, in standard moves
export interface Quote {
  p: number;                 // fair chance that YES wins, 0 to 1
  yes: number; no: number;   // what it costs to buy each side, in cents
  yesBid: number; noBid: number;   // what a side sells for when you cash out, in cents
  yesX: number; noX: number; // payout multiplier if it wins: 100 ÷ price
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

function erf(x: number) {   // Abramowitz and Stegun 7.1.26
  const s = Math.sign(x); x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return s * y;
}
const cdf = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));

/** One price a second over the last `secs` seconds, oldest first (the history is sampled every 250 ms). */
function perSecond(hist: Pt[], secs: number): number[] {
  const n = hist.length;
  if (n < 2) return [];
  const out: number[] = [];
  let t = hist[n - 1].t, i = n - 1;
  const stop = t - secs * 1000;
  while (t >= stop && i >= 0) {
    while (i > 0 && hist[i].t > t) i--;
    if (hist[i].t > t) break;
    out.push(hist[i].p); t -= 1000;
  }
  return out.reverse();
}

/** Volatility and momentum for one market, from its recent price history. `sigSlow` is the hours-long estimate. */
export function modelFor(hist: Pt[], sigSlow: number): Model {
  const s = perSecond(hist, 90);
  if (s.length < 20) return { sig: sigSlow, mu: 0, mom: 0 };
  let ss = 0;
  for (let i = 1; i < s.length; i++) { const r = Math.log(s[i] / s[i - 1]); ss += r * r; }
  const fast = Math.sqrt(ss / (s.length - 1));
  const sig = clamp(Math.sqrt(0.6 * sigSlow ** 2 + 0.4 * fast ** 2), sigSlow * 0.5, sigSlow * 3);
  const k = Math.min(30, s.length - 1), move = Math.log(s[s.length - 1] / s[s.length - 1 - k]);
  return { sig, mu: (0.15 * move) / k, mom: move / (sig * Math.sqrt(k)) };
}

/** Fair chance (0 to 1) that YES wins, with `t` seconds left and the price at `S`. */
export function fairChance(line: Line, S: number, m: Model, t: number): number {
  const end = (K: number) => (S > K ? 1 : S < K ? 0 : 0.5);
  const inside = line.kind === 'range' && line.lo != null && line.hi != null;
  if (t <= 0.05) return inside ? (S > line.lo! && S < line.hi! ? 1 : 0) : end(line.lo ?? S);
  const sd = m.sig * Math.sqrt(t);
  const drift = clamp(m.mu * t, -0.3 * sd, 0.3 * sd) - 0.5 * m.sig ** 2 * t;
  const above = (K: number) => cdf((Math.log(S / K) + drift) / sd);
  return inside ? Math.max(0, above(line.lo!) - above(line.hi!)) : above(line.lo ?? S);
}

/** Turn a fair chance into prices, with the spread. */
export function quote(p: number): Quote {
  const pc = clamp(p, 0.02, 0.96) * 100;
  const risk = 4 * (pc / 100) * (1 - pc / 100);        // 1 on a coin flip, towards 0 as it nears a certainty
  const half = 1 + 0.6 * risk;                         // half-spread in cents: 1¢ when one-sided, 1.6¢ on a coin flip
  const ask = (mid: number) => clamp(Math.ceil(mid + half), 2, 98);
  const bid = (mid: number) => clamp(Math.floor(mid - half), 1, 97);
  const yes = ask(pc), no = ask(100 - pc);
  return { p: clamp(p, 0, 1), yes, no, yesBid: bid(pc), noBid: bid(100 - pc), yesX: 100 / yes, noX: 100 / no };
}

/** "1.04x", "1.92x", "5.0x", "20x" for a price in cents. */
export function fmtX(cents: number): string {
  const x = 100 / cents;
  return (x >= 20 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2)) + 'x';
}
