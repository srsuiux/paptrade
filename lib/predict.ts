// How a simulated prediction round is priced and settled, modelled on real exchanges.
//   Settlement, as on Kalshi's short crypto markets: the average price over the last minute of the round, against
//   the average over the minute before it opened. At or above is Yes.
//   Price: on a real exchange the odds are whatever buyers and sellers agree on in an order book. There are no
//   other traders here, so a stand-in market maker quotes around an estimated chance, with a spread, and a small
//   wandering "crowd" lean. None of it is a forecast or advice.

export const AVERAGE = 60;   // seconds averaged at each end of a round

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
function cdf(z: number) {   // normal distribution, Abramowitz and Stegun 7.1.26
  const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return 0.5 * (1 + Math.sign(z) * erf);
}

/** Estimated chance that the last minute averages at or above the target.
 *  `sig` is movement per square-root second, `left` the seconds to go, `seen` the prices already in the last minute. */
export function chanceYes(price: number, target: number, sig: number, left: number, seen: number[]): number {
  let mean = price, variance: number;
  if (left >= AVERAGE || !seen.length) variance = sig * sig * Math.max(1, left - (2 * AVERAGE) / 3);
  else {   // part of the average is already fixed
    const done = seen.reduce((s, p) => s + p, 0) / seen.length, share = left / AVERAGE;
    mean = done * (1 - share) + price * share;
    variance = sig * sig * share * share * (left / 3);
  }
  const sd = price * Math.sqrt(variance);
  return sd > 0 ? cdf((mean - target) / sd) : mean >= target ? 1 : 0;
}

export interface Book { yes: number; no: number; chance: number }   // what each side costs in cents, and the middle price

/** The stand-in market: prices from 1¢ to 99¢, Yes and No together a little over 100¢. */
export function marketQuote(p: number, sym: string, now: number): Book {
  const seed = [...sym].reduce((s, c) => s + c.charCodeAt(0), 0);
  const lean = 3 * Math.sin(now / 17_000 + seed) + 2 * Math.sin(now / 6_100 + seed * 2);   // the crowd, a few cents either way
  const mid = clamp(p * 100 + lean * 4 * p * (1 - p), 0.5, 99.5);                          // and none once it is nearly settled
  const half = 0.4 + 0.8 * 4 * (mid / 100) * (1 - mid / 100);
  return { yes: clamp(Math.ceil(mid + half), 1, 99), no: clamp(Math.ceil(100 - mid + half), 1, 99), chance: Math.round(clamp(mid, 1, 99)) };
}
