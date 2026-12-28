// A made-up price for practising while a market is closed. It is worked out from the clock and the market's
// last real price, with no saved state, so a round can be settled the same way after a reload.
export interface Sim { base: number; sig: number }   // the last real price, and how much it moved per √second

const SPANS = [4, 20, 90, 600];   // seconds: quick flicker up to slow drift

function noise(key: string, n: number) {   // the same -1..1 for the same key and step, every time
  let h = 2166136261;
  for (const c of key + ':' + n) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
}

export function simPrice(sym: string, { base, sig }: Sim, t: number): number {
  let move = 0;
  for (const span of SPANS) {
    const at = t / (span * 1000), i = Math.floor(at), f = at - i, ease = f * f * (3 - 2 * f);
    const a = noise(sym + span, i), b = noise(sym + span, i + 1);
    move += (a + (b - a) * ease) * sig * Math.sqrt(span);
  }
  return base * (1 + move);
}

/** The average over the minute before `end`: a round's target, and what it settles on. */
export function simAverage(sym: string, sim: Sim, end: number): number {
  let sum = 0;
  for (let s = 0; s < 60; s++) sum += simPrice(sym, sim, end - s * 1000);
  return sum / 60;
}
