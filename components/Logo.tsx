'use client';
// paptrade mark: three one-minute candles inside the chart icon's axes. They trade one after another, each
// opening where the last one closed, and after the third the chart starts again.
// The prices are random and mean nothing: this is decoration, not a feed.
import { useEffect, useState } from 'react';

const TOP = 3, BOTTOM = 17.8;        // the icon's price area (y grows downwards)
const TICKS = 14, TICK_MS = 180;     // price updates in one candle
const HOLD = 8;                      // ticks the finished three stay up before the reset
const X = [8, 13.5, 19];
const clamp = (v: number) => Math.min(BOTTOM, Math.max(TOP, v));

/** The price through one round: a path for each candle, its first price the open and its last the close. */
function newRound(): number[][] {
  let price = 9 + Math.random() * 4;
  const firstUp = Math.random() < 0.5;
  // the first two go opposite ways, so there is always a green one and a red one; the third is anyone's
  return [firstUp, !firstUp, Math.random() < 0.5].map(up => {
    const open = price, size = 3 + Math.random() * 3.5;
    let close = clamp(open + (up ? -size : size));
    if (Math.abs(close - open) < 2) close = clamp(open + (up ? size : -size));   // no room that way
    const path = Array.from({ length: TICKS + 1 }, (_, i) =>
      i === 0 ? open : i === TICKS ? close : clamp(open + (close - open) * (i / TICKS) + (Math.random() - 0.5) * 4));
    price = close;
    return path;
  });
}

// a finished round, fixed, so the server and the browser draw the same thing (and for anyone who wants no motion)
const STILL = [[15, 14, 16, 10], [10, 8.5, 13, 12], [12, 13.5, 5, 6.5]];

export default function Logo({ size = 24 }: { size?: number }) {
  const [{ round, t }, setState] = useState({ round: STILL, t: Infinity });
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setState({ round: newRound(), t: 0 });
    const id = setInterval(() => setState(s => (s.t >= X.length * TICKS + HOLD ? { round: newRound(), t: 0 } : { ...s, t: s.t + 1 })), TICK_MS);
    return () => clearInterval(id);
  }, []);
  return (
    <svg className="ptlogo" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 3v16a2 2 0 0 0 2 2h16" />
      {round.map((path, i) => {
        if (t < i * TICKS) return null;   // its minute has not started
        const seen = path.slice(0, Math.min(path.length, t - i * TICKS + 1));
        const open = seen[0], now = seen[seen.length - 1];
        return (
          <g key={X[i]} style={{ color: now <= open ? 'var(--up)' : 'var(--dn)' }} stroke="currentColor" strokeWidth="1">
            <path d={`M${X[i]} ${Math.min(...seen)}V${Math.max(...seen)}`} />
            <rect x={X[i] - 1.8} y={Math.min(open, now)} width="3.6" height={Math.max(0.5, Math.abs(open - now))} rx="0.5" fill="currentColor" strokeWidth="0.6" />
          </g>
        );
      })}
    </svg>
  );
}
