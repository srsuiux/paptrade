'use client';
// The two lesson charts: the live call chart (seconds, with your lines to beat) and the history chart (minutes to hours).
import { useEffect, useId, useRef, useState } from 'react';
import { GSYMS, HIST_TFS, clock, durShort, type ChartKind, type GSym, type HistTf } from '@/lib/game';
import type { Feed, Pt } from '@/lib/gameFeed';
import { money } from './ui';

export interface Candle { t: number; o: number; h: number; l: number; c: number }

/** Group price points into candles of ms milliseconds; Heikin Ashi smooths them. */
export function toCandles(pts: Pt[], ms: number, ha: boolean): Candle[] {
  const out: Candle[] = [];
  for (const p of pts) {
    const t = Math.floor(p.t / ms) * ms, cur = out[out.length - 1];
    if (cur && cur.t === t) { cur.h = Math.max(cur.h, p.p); cur.l = Math.min(cur.l, p.p); cur.c = p.p; }
    else out.push({ t, o: cur ? cur.c : p.p, h: Math.max(p.p, cur ? cur.c : p.p), l: Math.min(p.p, cur ? cur.c : p.p), c: p.p });
  }
  return ha ? heikin(out) : out;
}
function heikin(out: Candle[]): Candle[] {
  const res: Candle[] = [];
  out.forEach((k, i) => {
    const c = (k.o + k.h + k.l + k.c) / 4, o = i ? (res[i - 1].o + res[i - 1].c) / 2 : (k.o + k.c) / 2;
    res.push({ t: k.t, o, c, h: Math.max(k.h, o, c), l: Math.min(k.l, o, c) });
  });
  return res;
}

/** Another open call on the same market, drawn faintly behind the one in focus. */
export interface OtherLine { lo: number | null; hi: number | null; end: number }

/* ---------- live call chart ---------- */

/** Live price chart on a time axis: the recent past on the left, then the time left until the finish line.
 *  With a line to beat, the price line and its fill are green on the winning side and red on the other.
 *  The vertical scale only changes when the price leaves it, so the picture stays steady. */
export function Spark({ sym, feed, now, secs, lo, hi, preview, start, end, frozen, chart, candleMs, others = [] }: {
  sym: GSym; feed: Feed; now: number; secs: number; lo: number | null; hi: number | null;
  preview: boolean; start: number | null; end: number | null; frozen: boolean; chart: ChartKind; candleMs: number; others?: OtherLine[];
}) {
  const W = 1000, H = 360, padY = 30;
  const uid = useId().replace(/[:]/g, '');
  const dom = useRef<{ mn: number; mx: number; sym: GSym } | null>(null);

  const anchor = start ?? now, finish = end ?? now + secs * 1000;
  const lastEnd = Math.max(finish, ...others.map(o => o.end));
  const past = Math.min(180_000, Math.max(45_000, secs * 1000 * (secs >= 300 ? 0.6 : 1.5)));
  const x0 = anchor - past, x1 = lastEnd + (lastEnd - x0) * 0.035;
  const stopAt = frozen && end ? end : Infinity;
  const pts = feed.hist[sym].filter(p => p.t >= x0 - 1000 && p.t <= stopAt);
  if (pts.length < 2) return <div className="gm-chart"><div className="gm-spark empty">Loading the last few minutes…</div></div>;

  // steady vertical scale
  const last = pts[pts.length - 1].p;
  const otherVals = others.flatMap(o => [o.lo, o.hi]).filter((v): v is number => v != null);
  const vals = pts.map(p => p.p).concat(lo != null ? [lo] : [], hi != null ? [hi] : [], otherVals);
  let need0 = Math.min(...vals), need1 = Math.max(...vals);
  const minSpan = last * feed.sig[sym] * Math.sqrt(secs) * 2.6;          // never zoom in past a few typical moves
  if (need1 - need0 < minSpan) { const m = (need0 + need1) / 2; need0 = m - minSpan / 2; need1 = m + minSpan / 2; }
  const d0 = dom.current, span = need1 - need0;
  if (!d0 || d0.sym !== sym || need0 < d0.mn || need1 > d0.mx || d0.mx - d0.mn > span * 2.2) {
    dom.current = { mn: need0 - span * 0.12, mx: need1 + span * 0.12, sym };
  }
  const { mn, mx } = dom.current!;
  const x = (t: number) => ((t - x0) / (x1 - x0)) * W;
  const y = (v: number) => padY + (1 - (v - mn) / (mx - mn)) * (H - padY * 2);

  const grid = niceTicks(mn, mx, 5);
  const xy = pts.map(p => [Math.max(0, x(p.t)), y(p.p)] as const);
  const line = xy.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join('');
  const [lastX, lastY] = xy[xy.length - 1];
  const finX = x(finish), entryX = start ? x(start) : null;
  const candles = chart === 'line' ? null : toCandles(pts, candleMs, chart === 'ha');
  const cw = Math.max(1.6, (candleMs / (x1 - x0)) * W * 0.66);

  const band = lo != null && hi != null, coloured = lo != null && !preview;
  const ly = lo != null ? y(lo) : 0, hy = hi != null ? y(hi) : 0;
  const tone = !coloured ? 'neu' : band ? (last > lo! && last < hi! ? 'win' : 'loss') : last > lo! ? 'win' : last < lo! ? 'loss' : 'neu';
  const winRects = band ? [[hy, ly - hy]] : coloured ? [[0, ly]] : [];
  const lossRects = band ? [[0, hy], [ly, H - ly]] : coloured ? [[ly, H - ly]] : [];
  const area = (base: number) => `${line}L${lastX.toFixed(1)},${base}L${xy[0][0].toFixed(1)},${base}Z`;
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  const left = Math.max(0, Math.ceil((finish - now) / 1000));

  return (
    <div className="gm-chart">
      <svg className="gm-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <defs>
          <clipPath id={`w${uid}`}>{winRects.map(([y0, h], i) => <rect key={i} x="0" y={y0} width={W} height={Math.max(0, h)} />)}</clipPath>
          <clipPath id={`l${uid}`}>{lossRects.map(([y0, h], i) => <rect key={i} x="0" y={y0} width={W} height={Math.max(0, h)} />)}</clipPath>
          <linearGradient id={`gw${uid}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" className="gm-stop-win" stopOpacity=".6" /><stop offset="1" className="gm-stop-win" stopOpacity=".04" /></linearGradient>
          <linearGradient id={`gl${uid}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" className="gm-stop-loss" stopOpacity=".04" /><stop offset="1" className="gm-stop-loss" stopOpacity=".6" /></linearGradient>
          <linearGradient id={`gn${uid}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" className="gm-stop-ink" stopOpacity=".14" /><stop offset="1" className="gm-stop-ink" stopOpacity="0" /></linearGradient>
          <pattern id={`f${uid}`} width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="14" className="gm-hatch" /></pattern>
        </defs>

        {grid.map(v => <line key={v} x1="0" x2={W} y1={y(v)} y2={y(v)} className="gm-grid" vectorEffect="non-scaling-stroke" />)}

        {/* the time still to run, up to the finish line */}
        <rect x={lastX} y="0" width={Math.max(0, finX - lastX)} height={H} fill={`url(#f${uid})`} className="gm-future" />
        {band && <rect x="0" width={W} y={hy} height={Math.max(1, ly - hy)} className="gm-band" />}
        {entryX != null && entryX > 0 && <line x1={entryX} x2={entryX} y1="0" y2={H} className="gm-entry" vectorEffect="non-scaling-stroke" />}

        {/* your other open calls on this market, faint */}
        {others.map((o, i) => (
          <g key={i} className="gm-other">
            {o.lo != null && <line x1="0" x2={W} y1={y(o.lo)} y2={y(o.lo)} vectorEffect="non-scaling-stroke" />}
            {o.hi != null && <line x1="0" x2={W} y1={y(o.hi)} y2={y(o.hi)} vectorEffect="non-scaling-stroke" />}
            <line x1={x(o.end)} x2={x(o.end)} y1="0" y2={H} vectorEffect="non-scaling-stroke" />
          </g>
        ))}

        {candles ? (
          <>
            {/* candles: zones behind them show the winning (green) and losing (red) side of the line */}
            {coloured && winRects.map(([y0, h], i) => <rect key={'w' + i} x="0" y={y0} width={W} height={Math.max(0, h)} className="gm-zone win" />)}
            {coloured && lossRects.map(([y0, h], i) => <rect key={'l' + i} x="0" y={y0} width={W} height={Math.max(0, h)} className="gm-zone loss" />)}
            {candles.map(k => {
              const cx = x(k.t + candleMs / 2), up = k.c >= k.o, top = y(Math.max(k.o, k.c)), bot = y(Math.min(k.o, k.c));
              if (cx < -cw) return null;
              return (
                <g key={k.t} className={'gm-cdl ' + (up ? 'win' : 'loss')}>
                  <line x1={cx} x2={cx} y1={y(k.h)} y2={y(k.l)} vectorEffect="non-scaling-stroke" />
                  <rect x={cx - cw / 2} width={cw} y={top} height={Math.max(1.2, bot - top)} />
                </g>
              );
            })}
          </>
        ) : coloured ? (
          <>
            <path d={area(band ? H : ly)} fill={`url(#gw${uid})`} clipPath={`url(#w${uid})`} />
            <path d={area(band ? 0 : ly)} fill={`url(#gl${uid})`} clipPath={`url(#l${uid})`} />
            <path d={line} className="gm-pl win" clipPath={`url(#w${uid})`} vectorEffect="non-scaling-stroke" />
            <path d={line} className="gm-pl loss" clipPath={`url(#l${uid})`} vectorEffect="non-scaling-stroke" />
          </>
        ) : (
          <>
            <path d={area(H)} fill={`url(#gn${uid})`} />
            <path d={line} className="gm-pl ink" vectorEffect="non-scaling-stroke" />
          </>
        )}

        {lo != null && <line x1="0" x2={W} y1={preview ? lastY : ly} y2={preview ? lastY : ly} className={'gm-strike' + (preview ? ' preview' : '')} vectorEffect="non-scaling-stroke" />}
        {hi != null && <line x1="0" x2={W} y1={hy} y2={hy} className="gm-strike" vectorEffect="non-scaling-stroke" />}
        <line x1={finX} x2={finX} y1="0" y2={H} className="gm-finish" vectorEffect="non-scaling-stroke" />
      </svg>

      {grid.map(v => <span key={v} className="gm-gridlbl" style={{ top: pct(y(v), H) }}>{money(v)}</span>)}
      <span className="gm-finlbl" style={{ left: pct(finX, W) }}>{frozen ? 'Settled' : start ? 'Finish' : `Finish · ${durShort(secs)} after you buy`}</span>
      <span className={'gm-nowdot ' + tone} style={{ left: pct(lastX, W), top: pct(lastY, H) }} />
      <span className={'gm-tag ' + tone} style={{ left: `calc(${pct(lastX, W)} + 14px)`, top: pct(lastY, H) }}>{money(last)}</span>
      {lo != null && !preview && Math.abs(ly - lastY) > 20 && <span className="gm-tag line edge" style={{ top: pct(ly, H) }}>{money(lo)}</span>}
      {hi != null && Math.abs(hy - lastY) > 20 && <span className="gm-tag line edge" style={{ top: pct(hy, H) }}>{money(hi)}</span>}
    </div>
  );
}

/* ---------- history chart ---------- */

const SHOW = 120;   // candles on screen

async function getJson(url: string) {
  const r = await fetch(url, { signal: AbortSignal.timeout(8000), cache: 'no-store' });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}
/** Recent candles: Deribit perpetual, or Coinbase spot if Deribit is unreachable. */
async function loadCandles(sym: GSym, sec: number): Promise<{ candles: Candle[]; source: string }> {
  const end = Date.now(), start = end - sec * 1000 * (SHOW + 10);
  try {
    const d = (await getJson(`https://www.deribit.com/api/v2/public/get_tradingview_chart_data?instrument_name=${GSYMS[sym].deribit}&start_timestamp=${start}&end_timestamp=${end}&resolution=${sec / 60}`)).result;
    const candles: Candle[] = (d?.ticks ?? []).map((t: number, i: number) => ({ t, o: d.open[i], h: d.high[i], l: d.low[i], c: d.close[i] }));
    if (candles.length > 2) return { candles, source: 'Deribit perpetual' };
  } catch { /* spot */ }
  const a = await getJson(`https://api.exchange.coinbase.com/products/${GSYMS[sym].coinbase}/candles?granularity=${sec}`);
  const candles = (a as number[][]).map(x => ({ t: x[0] * 1000, o: x[3], h: x[2], l: x[1], c: x[4] })).sort((p, q) => p.t - q.t);
  return { candles, source: 'Coinbase spot' };
}

function niceTicks(mn: number, mx: number, n = 5) {
  const raw = (mx - mn) / n, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
  const step = (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
  const out: number[] = [];
  for (let v = Math.ceil(mn / step) * step; v <= mx; v += step) out.push(v);
  return out;
}
const hhmm = (t: number, sec: number) => new Date(t).toLocaleTimeString([], sec >= 3600 ? { month: 'short', day: 'numeric', hour: '2-digit' } as Intl.DateTimeFormatOptions : { hour: '2-digit', minute: '2-digit' });

/** Minutes-to-hours candles for the same market, so you can read the bigger picture before a call.
 *  The last candle follows the live price. Hover to read a candle; your lines to beat are drawn in gold. */
export function HistoryChart({ sym, feed, tf, chart, lines }: { sym: GSym; feed: Feed; tf: HistTf; chart: ChartKind; lines: number[] }) {
  const sec = HIST_TFS.find(t => t.k === tf)!.sec;
  const [data, setData] = useState<{ key: string; candles: Candle[]; source: string } | null>(null);
  const [err, setErr] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const key = `${sym}-${tf}`;

  useEffect(() => {
    let alive = true;
    const load = () => loadCandles(sym, sec).then(r => { if (alive) { setData({ key, ...r }); setErr(false); } }).catch(() => { if (alive) setErr(true); });
    load();
    const id = setInterval(load, 30_000);
    return () => { alive = false; clearInterval(id); };
  }, [sym, sec, key]);

  if (!data || data.key !== key) return <div className="gm-hist"><div className="gm-spark empty">{err ? 'History could not be loaded. Retrying…' : 'Loading history…'}</div></div>;

  // the last candle follows the live price
  let cs = data.candles.slice(-SHOW);
  const live = feed.price[sym];
  if (live != null && cs.length) {
    const t = Math.floor(Date.now() / (sec * 1000)) * sec * 1000, lastC = cs[cs.length - 1];
    cs = lastC.t === t ? [...cs.slice(0, -1), { ...lastC, c: live, h: Math.max(lastC.h, live), l: Math.min(lastC.l, live) }]
      : t > lastC.t ? [...cs.slice(1), { t, o: lastC.c, h: Math.max(lastC.c, live), l: Math.min(lastC.c, live), c: live }] : cs;
  }
  const shown = chart === 'ha' ? heikin(cs) : cs;

  const W = 1000, H = 320, padY = 18, gutter = 0;
  const vals = shown.flatMap(k => [k.h, k.l]).concat(lines);
  let mn = Math.min(...vals), mx = Math.max(...vals);
  const pad = (mx - mn) * 0.08 || mn * 0.001; mn -= pad; mx += pad;
  const n = shown.length, slot = (W - gutter) / SHOW;
  const x = (i: number) => (SHOW - n + i + 0.5) * slot;
  const y = (v: number) => padY + (1 - (v - mn) / (mx - mn)) * (H - padY * 2);
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  const cw = Math.max(1.2, slot * 0.66);
  const lastK = shown[n - 1], up = lastK.c >= lastK.o;
  const line = shown.map((k, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(k.c).toFixed(1)}`).join('');
  const hk = hover != null ? shown[hover] : null;
  const xTicks = [0.15, 0.4, 0.65, 0.9].map(f => Math.min(n - 1, Math.max(0, Math.round(f * SHOW) - (SHOW - n))));

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width;
    const i = Math.round(fx * SHOW - 0.5) - (SHOW - n);
    setHover(i >= 0 && i < n ? i : null);
  };

  return (
    <div className="gm-hist" onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
      <svg className="gm-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        {niceTicks(mn, mx).map(v => <line key={v} x1="0" x2={W} y1={y(v)} y2={y(v)} className="gm-grid" vectorEffect="non-scaling-stroke" />)}
        {lines.map((v, i) => <line key={'s' + i} x1="0" x2={W} y1={y(v)} y2={y(v)} className="gm-strike" vectorEffect="non-scaling-stroke" />)}
        {chart === 'line'
          ? <path d={line} className="gm-pl ink" vectorEffect="non-scaling-stroke" />
          : shown.map((k, i) => {
            const cx = x(i), u = k.c >= k.o, top = y(Math.max(k.o, k.c)), bot = y(Math.min(k.o, k.c));
            return (
              <g key={k.t} className={'gm-cdl ' + (u ? 'win' : 'loss')}>
                <line x1={cx} x2={cx} y1={y(k.h)} y2={y(k.l)} vectorEffect="non-scaling-stroke" />
                <rect x={cx - cw / 2} width={cw} y={top} height={Math.max(1, bot - top)} />
              </g>
            );
          })}
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1="0" y2={H} className="gm-cross" vectorEffect="non-scaling-stroke" />}
      </svg>

      {niceTicks(mn, mx).map(v => <span key={v} className="gm-axis y" style={{ top: pct(y(v), H) }}>{v.toLocaleString('en-US', { maximumFractionDigits: v < 100 ? 2 : 0 })}</span>)}
      {xTicks.map((i, j) => <span key={j} className="gm-axis x" style={{ left: pct(x(i), W) }}>{hhmm(shown[i].t, sec)}</span>)}
      <span className={'gm-tag edge ' + (up ? 'win' : 'loss')} style={{ top: pct(y(lastK.c), H) }}>{money(lastK.c)}</span>
      <div className="gm-ohlc">
        {hk ? <>
          <span className="gm-muted">{new Date(hk.t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
          <span>O <b>{money(hk.o)}</b></span><span>H <b>{money(hk.h)}</b></span><span>L <b>{money(hk.l)}</b></span>
          <span>C <b className={hk.c >= hk.o ? 'win' : 'loss'}>{money(hk.c)}</b></span>
        </> : <span className="gm-muted">{data.source} · {tf} candles · hover to read one</span>}
      </div>
    </div>
  );
}
