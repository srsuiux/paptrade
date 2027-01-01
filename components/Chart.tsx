'use client';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react';
import BellIcon, { BELL_PATH } from './BellIcon';
import { clamp, fmt, MON, pad2, sgn } from '@/lib/format';
import { computeAll, heikinAshi, srLevels, volumeProfile, type IndSet } from '@/lib/indicators';
import { CANVAS, type Palette, type Theme } from '@/lib/theme';
import { dirOf, upnl } from '@/lib/engine';
import { useFeed } from '@/lib/hooks';
import { hitDrawing, moveHandle, newDrawing, renderDrawing, toolOf, translate, type DCtx, type Drawing, type DrawType, type Pt } from '@/lib/drawings';
import { analyse, ENTRY, type SignalSet } from '@/lib/signal';
import { modelStore } from '@/lib/modelStore';
import { paramsOf, studyLabel, studyOf, type Line } from '@/lib/studies';
import InsideCandle from './InsideCandle';
import type { ChartView } from '@/lib/popout';
import type { DrawStore } from '@/lib/drawStore';
import type { ChartSettings } from '@/lib/settings';
import type { AccountStore } from '@/lib/store';
import type { MarketFeed } from '@/lib/market';
import type { Candle, Closed, Position, Side } from '@/lib/types';

type Mods = Pick<PointerEvent, 'clientX' | 'clientY' | 'shiftKey' | 'metaKey' | 'ctrlKey'>;
const ALT_TOOLS: Record<string, DrawType> = { KeyT: 'trend', KeyH: 'hline', KeyV: 'vline', KeyF: 'fib' };

export interface ChartHandle { focus(id: number): void; center(): void; reset(): void; range(days: number): void; view(): ChartView; restore(v: ChartView): void; flash(good: boolean): void; snapshot(): void; exportCsv(): void }
interface Props {
  feed: MarketFeed; store: Pick<AccountStore, 'toast' | 'note' | 'setLevel' | 'close'> & Partial<Pick<AccountStore, 'closePart' | 'setTpPct'>>; draw: DrawStore; positions: Position[]; history: Closed[];
  settings: ChartSettings; setSettings: (p: Partial<ChartSettings>) => void; leverage: number; setLev: (n: number) => void; margin: string; setMargin: (s: string) => void;
  onInstant: (side: Side) => void; resetKey: string; theme: Theme; palette?: Palette; children?: ReactNode;
  compact?: boolean;   // a cell of the 2x2 grid: no quick Long/Short bar
  active?: boolean;    // only the active chart answers keyboard shortcuts (default true)
  studies?: string[];              // extra indicators, from lib/studies
  studyParams?: Record<string, number[]>;
  compare?: MarketFeed | null;     // a second market drawn over this one, as change from the left edge
  onSettings?: () => void;         // adds "Settings…" to the right-click menu
}

const FONT = '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif';
const AX = 76, TX = 24;
const MAX_BARS = 15000;   // most candles on screen: a week and a half of 1m
const STEPS = [60, 120, 300, 600, 900, 1800, 3600, 7200, 14400, 21600, 43200, 86400, 172800, 604800, 1209600, 2592000, 7776000, 31536000];   // time axis label spacing, seconds
const INSIDE_TFS = ['5m', '15m'];   // timeframes with the inside-candle view
const hexA = (hex: string, a: number) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };

type Arr = (number | null)[];
const sgnPct = (x: number) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(2)}%`;
// val stays null until a drag that started on the entry line has really moved
interface LineDrag { id: number; k: 'tp' | 'sl'; val: number | null; y0: number; fromEntry: boolean }
interface Measure { i0: number; p0: number; i1: number; p1: number; live: boolean }
interface Layout {
  pw: number; hp: number; avail: number; cw: number; start: number; n: number; lo: number; hi: number;
  Y: (p: number) => number; priceAt: (y: number) => number; idxToT: (i: number) => number; tToIdx: (t: number) => number; d: DCtx;
}

function niceTicks(min: number, max: number, count: number) {
  const raw = (max - min) / count, mag = Math.pow(10, Math.floor(Math.log10(raw))), nrm = raw / mag;
  const step = (nrm < 1.5 ? 1 : nrm < 3 ? 2 : nrm < 7 ? 5 : 10) * mag, ticks: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) ticks.push(v);
  return { ticks, dec: Math.min(6, Math.max(0, -Math.floor(Math.log10(step)))) };
}

const Chart = forwardRef<ChartHandle, Props>(function Chart(props, ref) {
  const { feed, store, draw } = props;
  useFeed(feed);                                        // re-render the HUD cards ~4x/second
  const cvRef = useRef<HTMLCanvasElement>(null), boxRef = useRef<HTMLDivElement>(null), legendRef = useRef<HTMLDivElement>(null), badgeRef = useRef<HTMLDivElement>(null), latestRef = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<null | { x: number; y: number; w: number; h: number; price: number; pt: Pt; alert?: { id: number; price: number } }>(null);
  const [alertPop, setAlertPop] = useState<null | { id: number; x: number; y: number; w: number; h: number; price: number }>(null);
  const P = useRef(props); P.current = props;
  const [inside, setInside] = useState<number | null>(null);   // start time of the candle being looked into
  const insideRef = useRef<number | null>(null); insideRef.current = inside;
  const [txt, setTxt] = useState<null | { id: number; x: number; y: number; value: string }>(null);
  const S = useRef({
    view: { visible: 120, offset: 0, follow: false }, anim: { on: false, until: 0, vis: 120, off: 0 },
    sr: null as null | { lo: number; hi: number }, manual: null as null | { lo: number; hi: number }, cur: { lo: 0, hi: 1 },
    focusId: null as number | null, hover: null as null | { x: number; y: number },
    drag: null as null | { x: number; y: number; off: number; man: null | { lo: number; hi: number } },
    lineDrag: null as LineDrag | null, measure: null as Measure | null, LY: null as Layout | null,
    IND: null as IndSet | null, ST: null as null | { key: string; shape: string; at: number; list: { name: string; pane: boolean; guides?: number[]; lines: Line[] }[] }, indAt: 0, shape: '', SIG: null as SignalSet | null, HA: null as Candle[] | null, key: '', W: 0, H: 0, DPR: 1, dirty: false,
    creating: null as null | { id: number; idx: number; down: { x: number; y: number } },
    edit: null as null | { id: number; kind: 'handle' | 'body'; i: number; start: Pt; orig: Pt[] },
    axis: null as null | { y0: number; lo: number; hi: number }, brushing: false,
  }).current;
  const invalidateRef = useRef<() => void>(() => {});

  useImperativeHandle(ref, () => ({
    focus(id) { startFocus(id); },
    center() {
      const ps = P.current.positions.filter(p => p.sym === feed.fs.sym);
      if (!ps.length) { store.toast('No open trade to center on'); return; }
      const keep = ps.find(p => p.id === S.focusId);
      startFocus((keep ?? ps[ps.length - 1]).id);
    },
    reset() { resetView(); },
    range(days) { showRange(days); },
    view() {
      const { visible, offset } = S.view, cs = feed.candles;
      return { bars: visible, end: offset > 0 ? cs[cs.length - 1 - offset]?.t ?? null : null };
    },
    restore(v) { restoreView(v); },
    flash(good) { const b = boxRef.current; if (!b) return; b.classList.remove('flash-up', 'flash-dn'); void b.offsetWidth; b.classList.add(good ? 'flash-up' : 'flash-dn'); },
    snapshot() {
      const cv = cvRef.current; if (!cv) return;
      const out = document.createElement('canvas'); out.width = cv.width; out.height = cv.height;   // add the theme background
      const o = out.getContext('2d')!; o.fillStyle = (P.current.palette ?? CANVAS[P.current.theme]).bg; o.fillRect(0, 0, out.width, out.height); o.drawImage(cv, 0, 0);
      out.toBlob(b => { if (b) download(b, 'png'); });
    },
    exportCsv() {
      if (!feed.candles.length) { store.toast('No candles loaded yet', 'bad'); return; }
      const rows = feed.candles.map(c => [new Date(c.t).toISOString(), c.o, c.h, c.l, c.c, c.v].join(','));
      download(new Blob([['time,open,high,low,close,volume', ...rows].join('\n')], { type: 'text/csv' }), 'csv');
    },
  }));

  function download(b: Blob, ext: string) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${feed.fs.sym}-${feed.tf.k}-${Date.now()}.${ext}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function goLatest() { S.focusId = null; S.view.follow = false; S.view.offset = 0; invalidateRef.current(); }
  function startFocus(id: number) {
    if (!P.current.settings.autoScale) P.current.setSettings({ autoScale: true });
    S.focusId = id; S.view.follow = true;
    S.anim.vis = S.view.visible; S.anim.off = S.view.offset; S.anim.on = true; S.anim.until = performance.now() + 700;
    invalidateRef.current();
  }
  function resetView() { S.focusId = null; S.view.follow = false; S.measure = null; S.view.visible = 120; S.view.offset = 0; S.manual = null; if (!P.current.settings.autoScale) P.current.setSettings({ autoScale: true }); invalidateRef.current(); }

  /** Show the same stretch of candles as the tab this one was opened from. */
  async function restoreView({ bars, end }: ChartView) {
    const tf = feed.tf, last = feed.candles[feed.candles.length - 1];
    if (!last) return;
    await feed.loadBack((end ?? last.t) - bars * tf.sec * 1000);
    if (feed.tf !== tf) return;
    const cs = feed.candles;
    let i = cs.length - 1;
    if (end != null) while (i > 0 && cs[i].t > end) i--;
    S.view.visible = clamp(bars, 20, MAX_BARS); S.view.offset = cs.length - 1 - i;
    invalidateRef.current();
  }
  /** Fit the last `days` days on screen, loading older candles first if needed. */
  async function showRange(days: number) {
    const tf = feed.tf, bars = (days * 86400) / tf.sec;
    if (!feed.candles.length) return;
    if (bars > MAX_BARS) { store.toast(`Too many ${tf.k} candles for that range. Pick a longer timeframe.`); return; }
    if (bars < 10) { store.toast(`Too few ${tf.k} candles for that range. Pick a shorter timeframe.`); return; }
    const from = feed.candles[feed.candles.length - 1].t - days * 86400000;
    await feed.loadBack(from);
    if (feed.tf !== tf) return;
    const cs = feed.candles, first = cs.findIndex(c => c.t > from);
    S.focusId = null; S.view.follow = false; S.view.offset = 0; S.manual = null; S.view.visible = clamp(cs.length - first, 20, MAX_BARS);
    if (!P.current.settings.autoScale) P.current.setSettings({ autoScale: true });
    invalidateRef.current();
  }

  useEffect(() => { S.focusId = null; S.view.follow = false; S.view.offset = 0; if (S.view.visible > 400) S.view.visible = 120; S.measure = null; S.sr = null; S.key = ''; S.manual = null; S.creating = null; setMenu(null); setInside(null); invalidateRef.current(); }, [props.resetKey, S]);
  useEffect(() => { invalidateRef.current(); }, [inside]);
  useEffect(() => { invalidateRef.current(); }, [props.positions, props.history, props.settings, props.leverage, props.theme, props.palette, props.studies, props.studyParams, props.compare]);
  useEffect(() => props.compare?.onTickEvent(() => invalidateRef.current()), [props.compare]);
  useEffect(() => { if (props.settings.autoScale) S.manual = null; }, [props.settings.autoScale, S]);

  useEffect(() => {
    const cv = cvRef.current!, g = cv.getContext('2d')!, box = boxRef.current!, legend = legendRef.current!;
    const candleIdx = (ts: number) => {
      const cs = feed.candles, n = cs.length; if (!n || ts < cs[0].t) return 0;
      let a = 0, b = n - 1; while (a < b) { const m = (a + b + 1) >> 1; if (cs[m].t <= ts) a = m; else b = m - 1; }
      return a;
    };
    const posOf = () => P.current.positions.filter(p => p.sym === feed.fs.sym);
    const lvl = (p: Position, k: 'tp' | 'sl') => (S.lineDrag && S.lineDrag.id === p.id && S.lineDrag.k === k && S.lineDrag.val != null ? S.lineDrag.val : p[k]);
    const myDrawings = () => (draw.hideAll ? [] : draw.drawings.filter(d => d.sym === feed.fs.sym && !d.hidden));

    function invalidate() { if (!S.dirty) { S.dirty = true; requestAnimationFrame(() => { S.dirty = false; draw_(); }); } }
    invalidateRef.current = invalidate;

    function resize() {
      const r = box.getBoundingClientRect();
      S.DPR = window.devicePixelRatio || 1; S.W = Math.floor(r.width); S.H = Math.floor(r.height);
      cv.width = S.W * S.DPR; cv.height = S.H * S.DPR; cv.style.width = S.W + 'px'; cv.style.height = S.H + 'px';
      draw_();   // sizing wipes the canvas: redraw now, or a blank frame gets painted
    }
    const ro = new ResizeObserver(resize); ro.observe(box);

    function focusStep() {
      const { view, anim } = S; if (!S.focusId || !view.follow) return;
      const p = posOf().find(x => x.id === S.focusId);
      if (!p) { S.focusId = null; view.follow = false; return; }
      const n = feed.candles.length, idx = candleIdx(p.ts), span = n - 1 - idx;
      const tv = clamp(Math.max(70, Math.round(span * 2.2)), 20, 400), center = idx + span / 2, to = n - 1 - (center + tv / 2);
      anim.on = performance.now() < anim.until;
      if (anim.on) { anim.vis += (tv - anim.vis) * 0.2; anim.off += (to - anim.off) * 0.2; } else { anim.vis = tv; anim.off = to; }
      view.visible = Math.round(anim.vis); view.offset = Math.round(anim.off);
      if (anim.on) invalidate();
    }

    function draw_() {
      const { W, H, DPR, view } = S, candles = feed.candles, st = P.current.settings, tf = feed.tf, fs = feed.fs, dec = fs.dec, ms = tf.sec * 1000;
      if (!W || !H) return;
      const f = (v: number | null | undefined, d = dec) => fmt(v, d);
      const C = P.current.palette ?? CANVAS[P.current.theme];
      g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, W, H); g.textBaseline = 'middle';
      const n = candles.length;
      if (n < 2) { g.fillStyle = C.muted; g.font = '13px ' + FONT; g.textAlign = 'center'; g.fillText('Loading market data…', W / 2, H / 2); legend.innerHTML = ''; return; }
      const key = `${n}|${candles[0].t}|${candles[n - 1].c}|${candles[n - 1].h}|${candles[n - 1].l}|${tf.k}|${fs.sym}|${JSON.stringify(st.p)}`;
      // with a week of candles, recalculating on every tick is too slow: a price change alone waits up to 0.3s
      const shape = `${n}|${candles[0].t}|${tf.k}|${fs.sym}|${JSON.stringify(st.p)}`;
      if (!S.IND || S.shape !== shape || (S.key !== key && (n < 3000 || Date.now() - S.indAt > 300))) {
        S.IND = computeAll(candles, tf.sec, st.p); S.SIG = null; S.HA = st.type === 'ha' ? heikinAshi(candles) : null; S.key = key; S.shape = shape; S.indAt = Date.now();
      }
      if (st.type === 'ha' && !S.HA) S.HA = heikinAshi(candles);
      const IND = S.IND, show = st.show, up = st.upColor, dn = st.dnColor, dc = st.type === 'ha' && S.HA ? S.HA : candles;

      const pw = W - AX, avail = H - TX;
      const hv = show.vol ? Math.round(avail * 0.13) : 0, hr = show.rsi ? Math.round(avail * 0.17) : 0, hm = show.macd ? Math.round(avail * 0.17) : 0;
      const hs = show.stoch ? Math.round(avail * 0.15) : 0;
      const picked = P.current.studies ?? [], saved = P.current.studyParams ?? {};
      // values from another market, timeframe or setting are never shown; only a price change may wait, as above
      const stShape = `${shape}|${picked.join()}|${JSON.stringify(saved)}`;
      if (!S.ST || S.ST.shape !== stShape || (S.ST.key !== key && (n < 3000 || Date.now() - S.ST.at > 300)))
        S.ST = { key, shape: stShape, at: Date.now(), list: picked.flatMap(k => { const s = studyOf(k); if (!s) return []; const p = paramsOf(s, saved[k]); return [{ name: studyLabel(s, p), pane: s.pane, guides: s.guides, lines: s.calc(candles, p) }]; }) };
      const over = S.ST.list.filter(s => !s.pane), panes = S.ST.list.filter(s => s.pane);
      // many panes share at most half the chart between them, so the candles keep their room
      const hx = panes.length ? Math.round(Math.min(avail * 0.14, Math.max(0, avail * 0.6 - hv - hr - hm - hs) / panes.length)) : 0;
      const hp = avail - hv - hr - hm - hs - hx * panes.length;
      focusStep();
      view.visible = clamp(view.visible, 20, MAX_BARS);
      view.offset = clamp(view.offset, -Math.floor(view.visible * 0.75), Math.max(0, n - 10));
      const SL = view.visible + 6, cw = pw / SL, end = n - 1 - view.offset, start = end - view.visible + 1;
      const X = (i: number) => (i - start + 0.5) * cw, i0 = Math.max(0, start), i1 = Math.min(end, n - 1);

      const myPos = posOf();
      const fp = S.focusId ? myPos.find(x => x.id === S.focusId) : undefined, foc = !!(fp && view.follow);
      let lo = Infinity, hi = -Infinity;
      for (let i = foc ? Math.max(i0, candleIdx(fp!.ts) - 12) : i0; i <= i1; i++) {
        const c = candles[i]; lo = Math.min(lo, c.l); hi = Math.max(hi, c.h);
        const bu = IND.bb.u[i], bl = IND.bb.l[i];
        if (show.bb && bu != null && bl != null) { hi = Math.max(hi, bu); lo = Math.min(lo, bl); }
      }
      // the other market, as the price this one would be at had it moved as much since the left edge
      const other = P.current.compare, cmp: Arr = [];
      if (other && other.mode !== 'demo' && other.tf.k === tf.k && other.candles.length > 1) {
        const oc = other.candles; let j = 0, baseO: number | null = null, baseC = 0;
        if (oc[0].t > candles[i0].t && !other.filling) other.loadBack(candles[i0].t);
        while (j < oc.length - 1 && oc[j + 1].t <= candles[i0].t) j++;
        for (let i = i0; i <= i1; i++) {
          while (j < oc.length - 1 && oc[j + 1].t <= candles[i].t) j++;
          if (oc[j].t > candles[i].t) continue;
          if (baseO == null) { baseO = oc[j].c; baseC = candles[i].c; }
          const v = baseC * (oc[j].c / baseO); cmp[i] = v; lo = Math.min(lo, v); hi = Math.max(hi, v);
        }
      }
      if (fp) for (const v of [fp.entry, lvl(fp, 'tp'), lvl(fp, 'sl')]) if (v) { hi = Math.max(hi, v); lo = Math.min(lo, v); }
      if (!isFinite(lo)) { lo = candles[n - 1].c * 0.99; hi = candles[n - 1].c * 1.01; }
      const padv = (hi - lo) * (foc ? 0.16 : 0.08) || 1; lo -= padv; hi += padv;
      if (S.sr && S.anim.on && foc) { lo = S.sr.lo + (lo - S.sr.lo) * 0.2; hi = S.sr.hi + (hi - S.sr.hi) * 0.2; }
      S.sr = { lo, hi };
      if (!st.autoScale) { if (!S.manual) S.manual = { lo, hi }; lo = S.manual.lo; hi = S.manual.hi; }
      const logS = st.log && lo > 0;
      if (st.log && lo <= 0) lo = Math.max(1e-9, hi * 1e-4);
      S.cur = { lo, hi };
      const PT = 10, PB = 10, H2 = hp - PT - PB, llo = Math.log(lo), lhi = Math.log(hi);
      const Y = (p: number) => PT + (1 - (logS ? (Math.log(Math.max(p, 1e-12)) - llo) / (lhi - llo) : (p - lo) / (hi - lo))) * H2;
      const priceAt = (y: number) => { const r = 1 - (y - PT) / H2; return logS ? Math.exp(llo + r * (lhi - llo)) : lo + r * (hi - lo); };
      const idxToT = (i: number) => {
        if (i <= 0) return candles[0].t + i * ms; if (i >= n - 1) return candles[n - 1].t + (i - (n - 1)) * ms;
        const a = Math.floor(i); return candles[a].t + (i - a) * (candles[a + 1].t - candles[a].t);
      };
      const tToIdx = (t: number) => {
        if (t <= candles[0].t) return (t - candles[0].t) / ms; if (t >= candles[n - 1].t) return n - 1 + (t - candles[n - 1].t) / ms;
        let a = 0, b = n - 1; while (a < b) { const m = (a + b + 1) >> 1; if (candles[m].t <= t) a = m; else b = m - 1; }
        return a + (t - candles[a].t) / (candles[a + 1].t - candles[a].t);
      };
      const dctx: DCtx = { g, W, pw, hp, pt: q => ({ x: X(tToIdx(q.t)), y: Y(q.p) }), priceY: Y, timeX: t => X(tToIdx(t)), fmtP: v => fmt(v, dec), barMs: ms, up, dn, lev: P.current.leverage, bg: C.bg, ink: C.ink, float: C.float };
      if (start < 100 && !feed.filling) feed.loadBack(candles[0].t - view.visible * ms);   // scrolled to the oldest candle: fetch more
      S.LY = { pw, hp, avail, cw, start, n, lo, hi, Y, priceAt, idxToT, tToIdx, d: dctx };

      const tLabel = (t: number, full?: boolean) => {
        const d = new Date(t), hmm = pad2(d.getHours()) + ':' + pad2(d.getMinutes()), dt = MON[d.getMonth()] + ' ' + d.getDate();
        if (tf.sec >= 86400) return dt; if (full) return dt + ' ' + hmm;
        return d.getHours() === 0 && d.getMinutes() === 0 ? dt : hmm;
      };
      const box2 = (x: number, y: number, w: number, h: number, fill: string, r = 3) => { g.fillStyle = fill; g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); g.fill(); };
      const tag = (text: string, x: number, y: number, bg: string, align: 'left' | 'right' = 'right', fg = '#fff') => {
        g.font = '11px ' + FONT; const w = g.measureText(text).width + 10, x0 = align === 'right' ? x - w : x;
        box2(x0, y - 8, w, 16, bg); g.fillStyle = fg; g.textAlign = 'left'; g.fillText(text, x0 + 5, y + 0.5);
      };
      /** A price alert's label: the bell, then the price. */
      const bellTag = (text: string, x: number, y: number) => {
        g.font = '11px ' + FONT; const w = g.measureText(text).width + 24, x0 = x - w;
        box2(x0, y - 8, w, 16, '#6b5a12'); g.fillStyle = '#fff'; g.textAlign = 'left'; g.fillText(text, x0 + 19, y + 0.5);
        g.save(); g.translate(x0 + 5, y - 6); g.scale(0.5, 0.5); g.fill(new Path2D(BELL_PATH)); g.restore();
      };
      const axisTag = (text: string, y: number, bg: string) => { box2(W - AX + 1, y - 9, AX - 2, 18, bg, 2); g.fillStyle = '#fff'; g.font = '11.5px ' + FONT; g.textAlign = 'left'; g.fillText(text, W - AX + 6, y + 0.5); };
      const path = (arr: Arr | number[], XX: (i: number) => number, YY: (v: number) => number, a: number, b: number) => {
        g.beginPath(); let pen = false;
        for (let i = a; i <= b; i++) { const v = arr[i]; if (v == null) { pen = false; continue; } const x = XX(i), y = YY(v); if (pen) g.lineTo(x, y); else { g.moveTo(x, y); pen = true; } }
      };

      // price axis (no grid lines)
      const tickN = Math.max(3, Math.floor(hp / 62)), base = candles[Math.min(i0, n - 1)].c;
      const nt = st.pct ? niceTicks((lo / base - 1) * 100, (hi / base - 1) * 100, tickN) : niceTicks(lo, hi, tickN);
      g.lineWidth = 1; g.font = '11.5px ' + FONT; g.textAlign = 'left';
      for (const v of nt.ticks) {
        const y = Math.round(Y(st.pct ? base * (1 + v / 100) : v)) + 0.5;
        g.fillStyle = C.muted; g.fillText(st.pct ? `${v > 0 ? '+' : ''}${v.toFixed(nt.dec)}%` : f(v, Math.max(nt.dec, dec > 2 ? dec - 1 : 0)), pw + 8, y);
      }
      // time axis: labels on round local times (hours, midnights, months), however far out the zoom is
      const gap = 80, step = STEPS.find(s => s >= tf.sec && (s / tf.sec) * cw >= gap) ?? STEPS[STEPS.length - 1];
      const slot = (t: number) => Math.floor((t - new Date(t).getTimezoneOffset() * 60000) / (step * 1000));
      g.textAlign = 'center'; let lastX = -Infinity;
      for (let i = Math.max(1, i0); i <= i1; i++) {
        if (slot(candles[i].t) === slot(candles[i - 1].t)) continue;
        const x = Math.round(X(i)) + 0.5; if (x - lastX < gap * 0.75 || x > pw - 20) continue;
        lastX = x;
        const d = new Date(candles[i].t), newDay = d.getDate() !== new Date(candles[i - 1].t).getDate();
        g.fillStyle = newDay ? C.text : C.muted;
        g.fillText(step >= 2592000 ? `${MON[d.getMonth()]} ${d.getFullYear()}` : newDay ? `${MON[d.getMonth()]} ${d.getDate()}` : tLabel(candles[i].t), x, avail + TX / 2);
      }
      g.strokeStyle = C.line; g.beginPath(); g.moveTo(pw + 0.5, 0); g.lineTo(pw + 0.5, H); g.moveTo(0, avail + 0.5); g.lineTo(W, avail + 0.5);
      if (hv) { g.moveTo(0, hp + 0.5); g.lineTo(W, hp + 0.5); }
      if (hr) { g.moveTo(0, hp + hv + 0.5); g.lineTo(W, hp + hv + 0.5); }
      if (hm) { g.moveTo(0, hp + hv + hr + 0.5); g.lineTo(W, hp + hv + hr + 0.5); }
      if (hs) { g.moveTo(0, hp + hv + hr + hm + 0.5); g.lineTo(W, hp + hv + hr + hm + 0.5); }
      panes.forEach((_, p) => { const y = hp + hv + hr + hm + hs + p * hx + 0.5; g.moveTo(0, y); g.lineTo(W, y); });
      g.stroke();

      g.save(); g.beginPath(); g.rect(0, 0, pw, hp); g.clip();   // lines stay inside the price pane

      // Bollinger bands
      if (show.bb) {
        g.beginPath(); let pen = false;
        for (let i = i0; i <= i1; i++) { const v = IND.bb.u[i]; if (v == null) continue; const x = X(i), y = Y(v); if (pen) g.lineTo(x, y); else g.moveTo(x, y); pen = true; }
        for (let i = i1; i >= i0; i--) { const v = IND.bb.l[i]; if (v == null) continue; g.lineTo(X(i), Y(v)); }
        g.closePath(); g.fillStyle = 'rgba(142,124,255,.08)'; g.fill();
        g.lineWidth = 1; g.strokeStyle = 'rgba(142,124,255,.7)';
        path(IND.bb.u, X, Y, i0, i1); g.stroke(); path(IND.bb.l, X, Y, i0, i1); g.stroke();
        g.setLineDash([3, 3]); path(IND.bb.mid, X, Y, i0, i1); g.stroke(); g.setLineDash([]);
      }

      // volume profile (visible range), drawn from the right edge behind the candles
      if (show.vp && i1 > i0) {
        const vp = volumeProfile(candles, i0, i1, lo, hi);
        if (vp.max > 0) {
          const full = pw * 0.2;
          vp.bins.forEach((b, r) => {
            const y0 = Y(lo + (r + 1) * vp.step), h = Math.max(1, Y(lo + r * vp.step) - y0 - 1), a = r >= vp.bot && r <= vp.top ? 0.34 : 0.15;
            const wu = (b.up / vp.max) * full, wd = (b.dn / vp.max) * full;
            g.fillStyle = hexA(up, a); g.fillRect(pw - wu - wd, y0, wu, h); g.fillStyle = hexA(dn, a); g.fillRect(pw - wd, y0, wd, h);
          });
          const poc = lo + (vp.poc + 0.5) * vp.step, y = Y(poc);
          g.strokeStyle = C.accent; g.lineWidth = 1; g.beginPath(); g.moveTo(0, y); g.lineTo(pw, y); g.stroke();
          g.font = '10.5px ' + FONT; g.fillStyle = C.accent; g.textAlign = 'right'; g.fillText('POC ' + f(poc), pw - 4, y - 7);
        }
      }

      // price series (chart type)
      const bw = Math.max(1, Math.floor(cw * 0.7));
      if (st.type === 'step' || st.type === 'markers') {
        g.lineWidth = 2; g.strokeStyle = up; g.beginPath();
        for (let i = i0; i <= i1; i++) { const x = X(i), y = Y(candles[i].c); if (i === i0) g.moveTo(x, y); else { if (st.type === 'step') g.lineTo(x, Y(candles[i - 1].c)); g.lineTo(x, y); } }
        g.stroke();
        if (st.type === 'markers' && cw > 4) { g.fillStyle = up; for (let i = i0; i <= i1; i++) { g.beginPath(); g.arc(X(i), Y(candles[i].c), 2.5, 0, 7); g.fill(); } }
      } else if (st.type === 'hlc') {
        g.beginPath();
        for (let i = i0; i <= i1; i++) g.lineTo(X(i), Y(candles[i].h));
        for (let i = i1; i >= i0; i--) g.lineTo(X(i), Y(candles[i].l));
        g.closePath(); g.fillStyle = hexA(up, 0.16); g.fill();
        g.lineWidth = 1; g.strokeStyle = up; path(candles.map(c => c.h), X, Y, i0, i1); g.stroke(); g.strokeStyle = dn; path(candles.map(c => c.l), X, Y, i0, i1); g.stroke();
        g.lineWidth = 2; g.strokeStyle = C.text; path(candles.map(c => c.c), X, Y, i0, i1); g.stroke();
      } else if (st.type === 'baseline') {
        const at = hp / 2, closes = candles.map(c => c.c);
        for (const [y0, col] of [[0, up], [at, dn]] as const) {
          g.save(); g.beginPath(); g.rect(0, y0, pw, at); g.clip();
          path(closes, X, Y, i0, i1); g.lineTo(X(i1), at); g.lineTo(X(i0), at); g.closePath(); g.fillStyle = hexA(col, 0.18); g.fill();
          g.lineWidth = 2; g.strokeStyle = col; path(closes, X, Y, i0, i1); g.stroke(); g.restore();
        }
        g.setLineDash([3, 3]); g.strokeStyle = C.guide; g.lineWidth = 1; g.beginPath(); g.moveTo(0, at); g.lineTo(pw, at); g.stroke(); g.setLineDash([]);
      } else if (st.type === 'columns' || st.type === 'highlow') {
        for (let i = i0; i <= i1; i++) {
          const c = candles[i], top = st.type === 'columns' ? Y(c.c) : Y(c.h), end = st.type === 'columns' ? hp : Y(c.l);
          g.fillStyle = hexA(c.c >= c.o ? up : dn, 0.75); g.fillRect(Math.round(X(i) - bw / 2), top, bw, Math.max(1, end - top));
        }
      } else if (st.type === 'line' || st.type === 'area') {
        const closes = candles.map(c => c.c);
        if (st.type === 'area') {
          g.beginPath(); let started = false, lastX = 0;
          for (let i = i0; i <= i1; i++) { const x = X(i), y = Y(closes[i]); if (!started) { g.moveTo(x, hp); g.lineTo(x, y); started = true; } else g.lineTo(x, y); lastX = x; }
          g.lineTo(lastX, hp); g.closePath();
          const gr = g.createLinearGradient(0, 0, 0, hp); gr.addColorStop(0, hexA(up, 0.35)); gr.addColorStop(1, hexA(up, 0.02)); g.fillStyle = gr; g.fill();
        }
        g.lineWidth = 2; g.strokeStyle = up; path(closes, X, Y, i0, i1); g.stroke();
      } else {
        let mostVol = 0; for (let i = i0; i <= i1; i++) mostVol = Math.max(mostVol, candles[i].v); mostVol ||= 1;
        for (let i = i0; i <= i1; i++) {
          const c = dc[i], x = Math.round(X(i)), isUp = c.c >= c.o, col = isUp ? up : dn;
          const yh = Y(c.h), yl = Y(c.l), yo = Y(c.o), yc = Y(c.c);
          g.fillStyle = col; g.strokeStyle = col;
          const w = st.type === 'volume' ? Math.max(1, Math.round(bw * (0.15 + 0.85 * (c.v / mostVol)))) : bw;
          if (st.type === 'bars') {
            g.lineWidth = 1; g.beginPath(); g.moveTo(x + 0.5, yh); g.lineTo(x + 0.5, yl); g.moveTo(x - bw / 2, Math.round(yo) + 0.5); g.lineTo(x + 0.5, Math.round(yo) + 0.5); g.moveTo(x + 0.5, Math.round(yc) + 0.5); g.lineTo(x + bw / 2, Math.round(yc) + 0.5); g.stroke();
            continue;
          }
          g.fillRect(x, Math.round(yh), 1, Math.max(1, Math.round(yl - yh)));
          if (cw < 2) continue;   // zoomed far out: the high to low line is all there is room for
          const bx = Math.round(x - w / 2), by = Math.round(Math.min(yo, yc)), bh = Math.max(1, Math.round(Math.abs(yo - yc)));
          if (st.type === 'hollow' && isUp) { g.fillStyle = C.bg; g.fillRect(bx, by, w, bh); g.lineWidth = 1; g.strokeRect(bx + 0.5, by + 0.5, Math.max(0, w - 1), Math.max(0, bh - 1)); }
          else g.fillRect(bx, by, w, bh);
        }
      }
      if (show.ema) { g.lineWidth = 1.3; g.strokeStyle = C.ema1; path(IND.e1, X, Y, i0, i1); g.stroke(); g.strokeStyle = C.ema2; path(IND.e2, X, Y, i0, i1); g.stroke(); }
      if (show.ma) { g.lineWidth = 1.8; g.strokeStyle = C.ma; path(IND.ma, X, Y, i0, i1); g.stroke(); }
      if (show.vwap) { g.lineWidth = 1.4; g.strokeStyle = C.vwap; g.setLineDash([6, 3]); path(IND.vwap, X, Y, i0, i1); g.stroke(); g.setLineDash([]); }

      const drawLine = (l: Line, YY: (v: number) => number, zero: number) => {
        g.strokeStyle = l.color; g.fillStyle = l.color; g.lineWidth = 1.3;
        if (l.style === 'dots') { for (let i = i0; i <= i1; i++) { const v = l.values[i]; if (v == null) continue; g.beginPath(); g.arc(X(i), YY(v), 1.6, 0, 7); g.fill(); } }
        else if (l.style === 'bars') { for (let i = i0; i <= i1; i++) { const v = l.values[i]; if (v == null) continue; g.fillStyle = hexA(v >= (l.values[i - 1] ?? v) ? up : dn, 0.7); g.fillRect(Math.round(X(i) - bw / 2), Math.min(zero, YY(v)), bw, Math.max(1, Math.abs(YY(v) - zero))); } }
        else { path(l.values, X, YY, i0, i1); g.stroke(); }
      };
      for (const s of over) for (const l of s.lines) drawLine(l, Y, hp);
      if (cmp.length) { g.lineWidth = 1.8; g.strokeStyle = '#ff9f43'; path(cmp, X, Y, i0, i1); g.stroke(); }

      // supertrend: one segment per direction, so the line breaks where it flips
      if (show.st) {
        g.lineWidth = 1.8;
        for (let i = Math.max(1, i0); i <= i1; i++) {
          const a = IND.st.v[i - 1], b = IND.st.v[i]; if (a == null || b == null || IND.st.dir[i] !== IND.st.dir[i - 1]) continue;
          g.strokeStyle = IND.st.dir[i] > 0 ? up : dn; g.beginPath(); g.moveTo(X(i - 1), Y(a)); g.lineTo(X(i), Y(b)); g.stroke();
        }
      }
      if (show.cross) for (let i = Math.max(1, i0); i <= i1; i++) {
        const a = IND.e1[i - 1], b = IND.e2[i - 1], c = IND.e1[i], d = IND.e2[i];
        if (a == null || b == null || c == null || d == null || (a > b) === (c > d)) continue;
        const bull = c > d, x = X(i), y = bull ? Y(candles[i].l) + 8 : Y(candles[i].h) - 8, s2 = bull ? 1 : -1;
        g.fillStyle = bull ? up : dn; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 5.5, y + 9 * s2); g.lineTo(x + 5.5, y + 9 * s2); g.closePath(); g.fill();
      }
      if (show.signal) S.SIG ??= analyse(candles, IND);
      const SIG = show.signal ? S.SIG : null;
      if (SIG) for (const t of SIG.trades) {   // an arrow with L / S on the candle where each signal trade starts
        if (t.i < i0 || t.i > i1) continue;
        const long = t.side === 'long', x = X(t.i), s2 = long ? 1 : -1, y = long ? Y(candles[t.i].l) + 6 : Y(candles[t.i].h) - 6;
        g.fillStyle = long ? up : dn; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 6, y + 8 * s2); g.lineTo(x + 6, y + 8 * s2); g.closePath(); g.fill();
        g.font = 'bold 11px ' + FONT; g.textAlign = 'center'; g.fillText(long ? 'L' : 'S', x, y + 16 * s2);
      }
      const past = show.model ? modelStore.get(fs.sym, tf.k) : undefined;
      if (past?.state === 'ready') {   // diamonds, so they are not mistaken for the rules signal's arrows
        const at = new Map(past.model.calls.map(k => [k.t, k]));
        for (let i = i0; i <= i1; i++) {
          const k = at.get(candles[i].t); if (!k) continue;
          const long = k.side === 'long', x = X(i), y = long ? Y(candles[i].l) + 12 : Y(candles[i].h) - 12;
          g.fillStyle = long ? up : dn; g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x + 6, y); g.lineTo(x, y + 6); g.lineTo(x - 6, y); g.closePath(); g.fill();
          g.font = 'bold 11px ' + FONT; g.textAlign = 'center'; g.fillText(`${long ? 'L' : 'S'} ${k.r > 0 ? '✓' : '✗'}`, x, y + (long ? 15 : -15));
        }
      }
      g.restore();
      const level = (v: number, color: string, label: string, dash: number[]) => {
        const y = Math.round(Y(v)) + 0.5; if (y < 4 || y > hp - 4) return;
        g.setLineDash(dash); g.strokeStyle = color; g.lineWidth = 1; g.beginPath(); g.moveTo(0, y); g.lineTo(pw, y); g.stroke(); g.setLineDash([]);
        g.font = '10.5px ' + FONT; g.fillStyle = color; g.textAlign = 'left'; g.fillText(label, pw * 0.4, y - 7);
      };
      const live = SIG?.trades[SIG.trades.length - 1];
      if (live && live.end == null) {
        level(live.entry, C.muted, `Signal ${live.side} entry ${f(live.entry)}`, [2, 3]);
        level(live.sl, dn, `Signal stop ${f(live.sl)}`, [6, 4]); level(live.tp, up, `Signal target ${f(live.tp)}`, [6, 4]);
      }
      if (show.sr && i1 - i0 > 12) {
        const tol = (IND.atr[n - 1] ?? candles[n - 1].c * 0.002) * 0.8;
        for (const l of srLevels(candles, i0, i1, tol)) level(l.price, l.price > candles[n - 1].c ? dn : up, `${l.price > candles[n - 1].c ? 'R' : 'S'} ${f(l.price)} ×${l.touches}`, [6, 4]);
      }
      if (show.pdl) {
        const today = Math.floor(Date.now() / 86400000) * 86400000, d = [...feed.daily].reverse().find(x => x.t < today);
        if (d) { level(d.h, C.ema2, 'PDH ' + f(d.h), [2, 3]); level(d.l, C.ema2, 'PDL ' + f(d.l), [2, 3]); level(d.c, C.muted, 'PDC ' + f(d.c), [2, 3]); }
      }

      // closed-trade markers
      if (st.overlay.markers) for (const h of P.current.history) {
        if (h.sym !== fs.sym) continue;
        const col = h.net >= 0 ? up : dn, j = candleIdx(h.ts), i = h.openTs ? candleIdx(h.openTs) : -1;
        const ok = (k: number, v: number) => k >= i0 && k <= i1 && Y(v) > 0 && Y(v) < hp;
        if (i >= 0 && (ok(i, h.entry) || ok(j, h.exit))) { g.setLineDash([3, 3]); g.strokeStyle = col; g.lineWidth = 1; g.beginPath(); g.moveTo(X(i), Y(h.entry)); g.lineTo(X(j), Y(h.exit)); g.stroke(); g.setLineDash([]); }
        if (i >= 0 && ok(i, h.entry)) { const x = X(i), y = Y(h.entry), s2 = h.side === 'long' ? 1 : -1; g.fillStyle = h.side === 'long' ? up : dn; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 5, y + 9 * s2); g.lineTo(x + 5, y + 9 * s2); g.closePath(); g.fill(); }
        if (ok(j, h.exit)) { g.fillStyle = col; g.strokeStyle = C.bg; g.lineWidth = 1.2; g.beginPath(); g.arc(X(j), Y(h.exit), 4, 0, 7); g.fill(); g.stroke(); }
      }

      // volume pane
      if (hv) {
        let vm = 0; for (let i = i0; i <= i1; i++) vm = Math.max(vm, candles[i].v);
        const top = hp, bh = hv - 8;
        for (let i = i0; i <= i1; i++) {
          const c = candles[i], h = vm ? (c.v / vm) * bh : 0;
          g.fillStyle = hexA(c.c >= c.o ? up : dn, 0.5); g.fillRect(Math.round(X(i) - bw / 2), top + hv - 3 - h, bw, h);
        }
        g.fillStyle = C.muted; g.textAlign = 'left'; g.font = '11px ' + FONT; g.fillText('Volume', 8, top + 10); g.fillText(fmt(vm, 2), pw + 8, top + 10);
      }
      if (hr) {
        const top = hp + hv, RY = (v: number) => top + 8 + (1 - v / 100) * (hr - 16);
        g.setLineDash([3, 4]); g.strokeStyle = C.guide;
        for (const lv of [30, 70]) { g.beginPath(); g.moveTo(0, RY(lv)); g.lineTo(pw, RY(lv)); g.stroke(); }
        g.setLineDash([]); g.fillStyle = 'rgba(179,136,255,.06)'; g.fillRect(0, RY(70), pw, RY(30) - RY(70));
        g.lineWidth = 1.3; g.strokeStyle = C.rsi; path(IND.rsi, X, RY, i0, i1); g.stroke();
        g.fillStyle = C.muted; g.textAlign = 'left'; g.font = '11px ' + FONT;
        g.fillText(`RSI ${st.p.rsiLen}`, 8, top + 10); g.fillText('70', pw + 8, RY(70)); g.fillText('30', pw + 8, RY(30));
        const lr = IND.rsi[n - 1]; if (lr != null) axisTag(lr.toFixed(1), RY(lr), '#6b4fa8');
      }
      if (hm) {
        const top = hp + hv + hr, M = IND.macd; let mm = 0;
        for (let i = i0; i <= i1; i++) for (const a of [M.m, M.s, M.h]) { const v = a[i]; if (v != null) mm = Math.max(mm, Math.abs(v)); }
        mm = mm || 1;
        const MY = (v: number) => top + hm / 2 - (v / mm) * (hm / 2 - 8);
        g.strokeStyle = C.guide; g.lineWidth = 1; g.beginPath(); g.moveTo(0, MY(0)); g.lineTo(pw, MY(0)); g.stroke();
        for (let i = i0; i <= i1; i++) { const v = M.h[i]; if (v == null) continue; g.fillStyle = hexA(v >= 0 ? up : dn, 0.55); g.fillRect(Math.round(X(i) - bw / 2), Math.min(MY(0), MY(v)), bw, Math.max(1, Math.abs(MY(v) - MY(0)))); }
        g.lineWidth = 1.3; g.strokeStyle = C.ema2; path(M.m, X, MY, i0, i1); g.stroke(); g.strokeStyle = C.accent; path(M.s, X, MY, i0, i1); g.stroke();
        g.fillStyle = C.muted; g.textAlign = 'left'; g.font = '11px ' + FONT; g.fillText(`MACD ${st.p.macdF} ${st.p.macdS} ${st.p.macdSig}`, 8, top + 10);
      }

      if (hs) {
        const top = hp + hv + hr + hm, SY = (v: number) => top + 8 + (1 - v / 100) * (hs - 16);
        g.setLineDash([3, 4]); g.strokeStyle = C.guide; g.lineWidth = 1;
        for (const lv of [20, 80]) { g.beginPath(); g.moveTo(0, SY(lv)); g.lineTo(pw, SY(lv)); g.stroke(); }
        g.setLineDash([]); g.lineWidth = 1.3; g.strokeStyle = C.ema2; path(IND.stoch.k, X, SY, i0, i1); g.stroke(); g.strokeStyle = C.accent; path(IND.stoch.d, X, SY, i0, i1); g.stroke();
        g.fillStyle = C.muted; g.textAlign = 'left'; g.font = '11px ' + FONT; g.fillText('Stoch 14 3 3', 8, top + 10); g.fillText('80', pw + 8, SY(80)); g.fillText('20', pw + 8, SY(20));
      }

      panes.forEach((s, p) => {
        const top = hp + hv + hr + hm + hs + p * hx;
        let a = Infinity, b = -Infinity;
        for (const l of s.lines) for (let i = i0; i <= i1; i++) { const v = l.values[i]; if (v != null) { a = Math.min(a, v); b = Math.max(b, v); } }
        for (const v of s.guides ?? []) { a = Math.min(a, v); b = Math.max(b, v); }
        if (!isFinite(a)) return;
        const PY = (v: number) => top + 8 + (1 - (v - a) / (b - a || 1)) * (hx - 16);
        g.save(); g.beginPath(); g.rect(0, top, pw, hx); g.clip();
        g.setLineDash([3, 4]); g.strokeStyle = C.guide; g.lineWidth = 1;
        for (const v of s.guides ?? []) { g.beginPath(); g.moveTo(0, PY(v)); g.lineTo(pw, PY(v)); g.stroke(); }
        g.setLineDash([]);
        for (const l of s.lines) drawLine(l, PY, PY(Math.max(a, Math.min(b, 0))));
        g.restore();
        g.fillStyle = C.muted; g.textAlign = 'left'; g.font = '11px ' + FONT; const hx0 = S.hover, at = hx0 && !S.drag && hx0.x >= 0 && hx0.x < pw ? clamp(Math.round(hx0.x / cw - 0.5 + start), i0, i1) : n - 1;
        g.fillText(s.name, 8, top + 10);
        let tx = 16 + g.measureText(s.name).width;
        for (const l of s.lines) { const v = l.values[at]; if (v == null) continue; const t = Math.abs(v) >= 1000 ? fmt(v, 0) : v.toFixed(Math.abs(v) < 1 ? 4 : 2); g.fillStyle = l.color; g.fillText(t, tx, top + 10); tx += g.measureText(t).width + 8; }
        g.fillStyle = C.muted;
        for (const v of s.guides ?? []) g.fillText(String(v), pw + 8, PY(v));
        const last = s.lines[0].values[n - 1]; if (last != null) axisTag(Math.abs(last) >= 1000 ? fmt(last, 0) : last.toFixed(Math.abs(last) < 1 ? 4 : 2), PY(last), '#3a4557');
      });

      // last price line + tag + candle countdown
      const lc = candles[n - 1], lp = lc.c, upNow = lc.c >= lc.o;
      if (st.overlay.priceLine) {
        const y = clamp(Y(lp), 10, hp - 10);
        g.setLineDash([4, 4]); g.strokeStyle = upNow ? up : dn; g.lineWidth = 1;
        g.beginPath(); g.moveTo(0, Math.round(y) + 0.5); g.lineTo(pw, Math.round(y) + 0.5); g.stroke(); g.setLineDash([]);
        axisTag(f(lp), y, upNow ? up : dn);
        if (st.overlay.countdown) {
          const sl2 = Math.floor(Math.max(0, lc.t + tf.sec * 1000 - Date.now()) / 1000);
          const cd = sl2 >= 3600 ? `${Math.floor(sl2 / 3600)}:${pad2(Math.floor((sl2 % 3600) / 60))}:${pad2(sl2 % 60)}` : `${pad2(Math.floor(sl2 / 60))}:${pad2(sl2 % 60)}`;
          box2(W - AX + 1, y + 10, AX - 2, 16, C.line, 2); g.fillStyle = C.muted; g.font = '11px ' + FONT; g.textAlign = 'left'; g.fillText(cd, W - AX + 6, y + 18.5);
        }
      }

      // the candle whose inside view is open
      if (insideRef.current != null) {
        const i = candleIdx(insideRef.current);
        if (candles[i]?.t === insideRef.current && i >= i0 && i <= i1) { g.strokeStyle = C.accent; g.lineWidth = 1.5; const w = Math.max(6, cw); g.strokeRect(X(i) - w / 2, Y(candles[i].h) - 5, w, Y(candles[i].l) - Y(candles[i].h) + 10); }
      }

      // user drawings
      const sel = draw.selected;
      for (const d of myDrawings()) renderDrawing(dctx, d, d.id === sel && draw.tool === 'cursor');

      // price alerts
      if (st.overlay.alerts) for (const a of draw.alerts.filter(x => x.sym === fs.sym)) {
        const y = Y(a.price); if (y < 4 || y > hp - 4) continue;
        g.setLineDash([2, 4]); g.strokeStyle = C.ema1; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, y); g.lineTo(pw, y); g.stroke(); g.setLineDash([]);
        bellTag(f(a.price), pw - 8, y); axisTag(f(a.price), y, '#6b5a12');
      }

      // open positions: risk/reward zones, entry, TP, SL, liquidation
      const price = feed.mkt.price;
      if (st.overlay.positions) for (const p of myPos) {
        const col = p.side === 'long' ? up : dn, pnl = upnl(p, price ?? p.entry), ye = Y(p.entry), tp = lvl(p, 'tp'), sl = lvl(p, 'sl');
        const line = (y: number, color: string, dash: number[], w = 1) => { if (y < 4 || y > hp - 4) return false; g.setLineDash(dash); g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.moveTo(0, Math.round(y) + 0.5); g.lineTo(pw, Math.round(y) + 0.5); g.stroke(); g.setLineDash([]); return true; };
        if (st.overlay.zones && (tp || sl)) {
          const ei = candleIdx(p.ts), x0 = clamp(X(ei), 0, pw), zy = (v: number) => clamp(Y(v), 0, hp);
          if (x0 < pw) {
            if (tp) { g.fillStyle = hexA(up, 0.13); g.fillRect(x0, Math.min(ye, zy(tp)), pw - x0, Math.abs(zy(tp) - ye)); }
            if (sl) { g.fillStyle = hexA(dn, 0.13); g.fillRect(x0, Math.min(ye, zy(sl)), pw - x0, Math.abs(zy(sl) - ye)); }
          }
        }
        if (line(ye, col, [8, 4], 1.4)) tag(`${p.side === 'long' ? '▲ LONG' : '▼ SHORT'} ${p.lev}x  ${sgn(pnl)}${tp && sl ? '' : '  ⇕ drag for TP / SL'}`, pw - 8, ye, pnl >= 0 ? up : dn);
        if (st.overlay.liq && line(Y(p.liq), dn, [2, 3])) tag('LIQ ' + f(p.liq), 8, Y(p.liq), '#7a2b2a', 'left');
        if (tp && line(Y(tp), up, [4, 3], 1.2)) { tag(`TP ${f(tp)}  ${sgn(upnl(p, tp) * (p.tpPct ?? 100) / 100)}${(p.tpPct ?? 100) < 100 ? `  closes ${p.tpPct}%` : ''}`, 8, Y(tp), '#1d6b63', 'left'); axisTag(f(tp), Y(tp), '#1d6b63'); }
        if (sl && line(Y(sl), dn, [4, 3], 1.2)) { tag(`SL ${f(sl)}  ${sgn(upnl(p, sl))}`, 8, Y(sl), '#7a2b2a', 'left'); axisTag(f(sl), Y(sl), '#7a2b2a'); }
      }

      // crosshair
      const { hover, drag } = S; let hIdx: number | null = null;
      if (hover && !drag && hover.x >= 0 && hover.x < pw && hover.y >= 0 && hover.y < avail) {
        hIdx = clamp(Math.round(hover.x / cw - 0.5 + start), i0, i1);
        const x = Math.round(X(hIdx)) + 0.5, y = Math.round(hover.y) + 0.5;
        g.setLineDash([4, 4]); g.strokeStyle = C.cross; g.lineWidth = 1;
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x, avail); g.moveTo(0, y); g.lineTo(pw, y); g.stroke(); g.setLineDash([]);
        if (hover.y < hp) axisTag(f(priceAt(hover.y)), hover.y, '#3a4557');
        const label = tLabel(candles[hIdx].t, true); g.font = '11.5px ' + FONT;
        const tw = g.measureText(label).width + 14; box2(clamp(x - tw / 2, 0, pw - tw), avail + 3, tw, 18, '#3a4557', 2);
        g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText(label, clamp(x, tw / 2, pw - tw / 2), avail + TX / 2 + 1);
      }

      // measure tool
      const m = S.measure;
      if (m) {
        const x0 = (m.i0 - start + 0.5) * cw, x1 = (m.i1 - start + 0.5) * cw, y0 = Y(m.p0), y1 = Y(m.p1), upM = m.p1 >= m.p0, rgb = upM ? '38,166,154' : '239,83,80';
        g.fillStyle = `rgba(${rgb},.16)`; g.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
        g.strokeStyle = `rgba(${rgb},.9)`; g.lineWidth = 1; g.strokeRect(Math.min(x0, x1) + 0.5, Math.min(y0, y1) + 0.5, Math.abs(x1 - x0), Math.abs(y1 - y0));
        const dp = m.p1 - m.p0, pc = (dp / m.p0) * 100, bars = Math.abs(Math.round(m.i1 - m.i0)), sec = bars * tf.sec, lev = P.current.leverage;
        const dur = sec < 3600 ? Math.round(sec / 60) + 'm' : sec < 86400 ? Math.floor(sec / 3600) + 'h ' + Math.round((sec % 3600) / 60) + 'm' : Math.floor(sec / 86400) + 'd ' + Math.round((sec % 86400) / 3600) + 'h';
        tag(`${dp >= 0 ? '+' : ''}${f(dp)} (${pc >= 0 ? '+' : ''}${pc.toFixed(2)}%) · ${bars} bars · ${dur} · ${pc >= 0 ? '+' : ''}${(pc * lev).toFixed(1)}% ROE @${lev}x`,
          clamp(Math.min(x0, x1), 4, Math.max(4, pw - 360)), clamp(Math.min(y0, y1) - 14, 12, hp - 12), upM ? '#1d6b63' : '#7a2b2a', 'left');
      }

      // legend
      legend.style.display = st.overlay.legend ? 'flex' : 'none';
      const li = hIdx ?? n - 1, c = candles[li], cls = c.c >= c.o ? 'up' : 'dn', chg = ((c.c - c.o) / c.o) * 100;
      let L = `<span class="ttl">${fs.sym}${fs.cat === 'Crypto' ? '-PERP' : ''} · ${tf.k}${st.type === 'ha' ? ' · HA' : ''}</span><span>O <b class="${cls}">${f(c.o)}</b></span><span>H <b class="${cls}">${f(c.h)}</b></span>` +
        `<span>L <b class="${cls}">${f(c.l)}</b></span><span>C <b class="${cls}">${f(c.c)}</b></span><span class="${cls}">${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%</span><span>Vol <b>${fmt(c.v, 2)}</b></span>`;
      if (show.ema) L += `<span style="color:${C.ema1}">EMA${st.p.ema1} ${f(IND.e1[li])}</span><span style="color:${C.ema2}">EMA${st.p.ema2} ${f(IND.e2[li])}</span>`;
      if (show.ma && IND.ma[li] != null) L += `<span style="color:${C.ma}">${st.p.maType.toUpperCase()}${st.p.ma} ${f(IND.ma[li])}</span>`;
      if (show.vwap) L += `<span style="color:${C.vwap}">VWAP ${f(IND.vwap[li])}</span>`;
      const atr = IND.atr[li]; if (atr != null) L += `<span>ATR14 <b>${f(atr)}</b> (${((atr / c.c) * 100).toFixed(2)}%)</span>`;
      if (show.macd && IND.macd.m[li] != null) L += `<span style="color:${C.ema2}">MACD ${f(IND.macd.m[li])}</span>`;
      if (show.bb) L += `<span style="color:${C.bb}">BB ${f(IND.bb.l[li])} / ${f(IND.bb.u[li])}</span>`;
      const sv = IND.st.v[li]; if (show.st && sv != null) L += `<span class="${IND.st.dir[li] > 0 ? 'up' : 'dn'}">Supertrend ${f(sv)}</span>`;
      const sk = IND.stoch.k[li]; if (show.stoch && sk != null) L += `<span style="color:${C.ema2}">Stoch ${sk.toFixed(1)}</span>`;
      const rs = IND.rsi[li]; if (show.rsi && rs != null) L += `<span style="color:${C.rsi}">RSI ${rs.toFixed(1)}</span>`;
      const sc = SIG?.score[Math.min(li, n - 2)];
      if (sc != null) L += `<span class="${sc >= ENTRY ? 'up' : sc <= -ENTRY ? 'dn' : ''}">Signal ${sc > 0 ? '+' : ''}${sc.toFixed(0)}</span>`;
      if (other && cmp.length) { const a = cmp.findIndex(v => v != null), z = cmp[li] ?? cmp[i1]; if (a >= 0 && z != null) L += `<span style="color:#ff9f43">${other.fs.sym} ${z >= cmp[a]! ? '+' : ''}${((z / cmp[a]! - 1) * 100).toFixed(2)}% vs ${fs.sym} ${sgnPct(candles[li].c / candles[a].c - 1)}</span>`; }
      for (const s of over) { const v = s.lines[0].values[li]; if (v != null) L += `<span style="color:${s.lines[0].color}">${s.name} ${f(v)}</span>`; }
      legend.innerHTML = L;
      if (badgeRef.current) badgeRef.current.hidden = !(S.focusId && view.follow);
      if (latestRef.current) latestRef.current.hidden = view.offset === 0 || !!(S.focusId && view.follow);

      // tool hint
      if (draw.tool !== 'cursor') { g.fillStyle = C.float; g.font = '12px ' + FONT; const h = toolOf(draw.tool).hint, w = g.measureText(h).width + 20; g.fillRect(pw / 2 - w / 2, hp - 30, w, 22); g.fillStyle = C.text; g.textAlign = 'center'; g.fillText(h, pw / 2, hp - 19); }
    }

    /* ---------------- interaction ---------------- */
    const plotCW = () => (S.W - AX) / (S.view.visible + 6);
    const idxAt = (x: number) => x / S.LY!.cw - 0.5 + S.LY!.start;
    const rel = (e: { clientX: number; clientY: number }) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    function toPt(x: number, y: number, snap: boolean, flip = false): Pt {
      const L = S.LY!; let idx = idxAt(x), p = L.priceAt(y);
      if (snap && draw.magnet !== flip) {
        const i = clamp(Math.round(idx), 0, L.n - 1), c = feed.candles[i];
        if (c) { p = [c.o, c.h, c.l, c.c].reduce((b, v) => (Math.abs(v - p) < Math.abs(b - p) ? v : b)); idx = i; }
      }
      return { t: L.idxToT(idx), p };
    }
    /** TradingView modifiers: Shift locks lines to 45° steps (and boxes to squares); Cmd/Ctrl flips the magnet. */
    function placePt(x: number, y: number, m: Mods, type: DrawType, anchor?: Pt): Pt {
      const line = type === 'trend' || type === 'ray' || type === 'arrow' || type === 'channel';
      if (!m.shiftKey || !anchor || !(line || type === 'rect')) return toPt(x, y, true, m.metaKey || m.ctrlKey);
      const a = S.LY!.d.pt(anchor), dx = x - a.x, dy = y - a.y;
      if (type === 'rect') { const s = Math.max(Math.abs(dx), Math.abs(dy)); return toPt(a.x + (dx < 0 ? -s : s), a.y + (dy < 0 ? -s : s), false); }
      const step = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)), ang = step * (Math.PI / 4);
      const len = dx * Math.cos(ang) + dy * Math.sin(ang);
      const q = toPt(a.x + len * Math.cos(ang), a.y + len * Math.sin(ang), false);
      // exactly level / exactly upright, with no pixel rounding
      return step % 4 === 0 ? { t: q.t, p: anchor.p } : Math.abs(step % 4) === 2 ? { t: anchor.t, p: q.p } : q;
    }
    /** The fixed end a dragged handle is measured against. */
    const anchorOf = (d: Drawing, i: number): Pt | undefined =>
      d.type === 'channel' ? (i < 2 ? d.pts[1 - i] : undefined) : d.pts.length === 2 ? d.pts[1 - i] : undefined;
    function hitLine(x: number, y: number) {
      const L = S.LY; if (!L || x >= L.pw || y > L.hp || !P.current.settings.overlay.positions) return null;
      for (const p of posOf()) for (const k of ['tp', 'sl'] as const) { const v = lvl(p, k); if (v && Math.abs(L.Y(v) - y) <= 6) return { p, k }; }
      // the right-hand end of an entry line (by its label): drag out a new stop or target
      if (x >= L.pw - 260) for (const p of posOf()) if ((!p.tp || !p.sl) && Math.abs(L.Y(p.entry) - y) <= 8) return { p, k: 'new' as const };
      return null;
    }
    function hitDraw(x: number, y: number) {
      const L = S.LY; if (!L) return null;
      const list = myDrawings(), sel = list.find(d => d.id === draw.selected);
      if (sel) { const h = hitDrawing(L.d, sel, x, y, true); if (h) return { d: sel, h }; }
      for (let i = list.length - 1; i >= 0; i--) { const h = hitDrawing(L.d, list[i], x, y, false); if (h) return { d: list[i], h }; }
      return null;
    }
    const finishCreate = (d: Drawing) => {
      S.creating = null; draw.touch();
      if (d.type === 'text') { const q = S.LY!.d.pt(d.pts[0]); setTxt({ id: d.id, x: q.x, y: q.y, value: '' }); }
      if (!draw.stay) draw.setTool('cursor'); else draw.select(null);
      draw.select(d.id);
    };
    function advance(x: number, y: number, m: Mods) {
      const cr = S.creating; if (!cr) return; const d = draw.get(cr.id); if (!d) { S.creating = null; return; }
      d.pts[cr.idx] = placePt(x, y, m, d.type, cr.idx === 1 ? d.pts[0] : undefined);
      if (cr.idx >= toolOf(d.type).pts - 1) finishCreate(d);
      else { cr.idx++; d.pts[cr.idx] = { ...d.pts[cr.idx - 1] }; cr.down = { x, y }; draw.emit(); }
    }

    let last: Mods | null = null;
    const onMove = (e: Mods) => {
      last = { clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey };
      const h = rel(e); S.hover = h; const L = S.LY;
      if (S.axis && L) {
        const sc = Math.exp((h.y - S.axis.y0) / 180), mid = (S.axis.lo + S.axis.hi) / 2, half = ((S.axis.hi - S.axis.lo) / 2) * sc;
        S.manual = { lo: mid - half, hi: mid + half };
      } else if (S.lineDrag && L) {
        const ld = S.lineDrag, p = posOf().find(x => x.id === ld.id);
        if (p) {
          const px = L.priceAt(h.y), d = dirOf(p.side), cur = feed.mkt.price ?? p.entry, eps = cur * 0.0002;
          if (ld.fromEntry) {
            if (Math.abs(h.y - ld.y0) < 5) ld.val = null;
            else ld.k = (px - cur) * d > 0 ? 'tp' : 'sl';   // the profit side of the current price is the target
            if (Math.abs(h.y - ld.y0) < 5) return invalidate();
          }
          // measured against the current price, so a stop can be pulled past the entry to lock in profit
          ld.val = ld.k === 'tp' ? (d > 0 ? Math.max(px, cur + eps) : Math.min(px, cur - eps))
            : (d > 0 ? clamp(px, p.liq + eps, cur - eps) : clamp(px, cur + eps, p.liq - eps));
        }
      } else if (S.measure?.live && L) { S.measure.i1 = idxAt(h.x); S.measure.p1 = L.priceAt(h.y); }
      else if (S.creating && L) {
        const d = draw.get(S.creating.id); if (d) { d.pts[S.creating.idx] = placePt(h.x, h.y, e, d.type, S.creating.idx === 1 ? d.pts[0] : undefined); draw.emit(); }
      } else if (S.brushing && L) {
        const d = draw.get(draw.selected); if (d && d.type === 'brush') { const q = L.d.pt(d.pts[d.pts.length - 1]); if (Math.hypot(q.x - h.x, q.y - h.y) > 3) { d.pts.push(toPt(h.x, h.y, false)); draw.emit(); } }
      } else if (S.edit && L) {
        const d = draw.get(S.edit.id);
        if (d) {
          if (S.edit.kind === 'handle') moveHandle(d, S.edit.i, placePt(h.x, h.y, e, d.type, anchorOf(d, S.edit.i)));
          else {
            const raw = toPt(h.x, h.y, false), from = L.d.pt(S.edit.start);
            // Shift while moving: slide only sideways or only up/down
            const lock = e.shiftKey ? (Math.abs(h.x - from.x) > Math.abs(h.y - from.y) ? 'x' : 'y') : null;
            translate(d, S.edit.orig, lock === 'y' ? 0 : raw.t - S.edit.start.t, lock === 'x' ? 0 : raw.p - S.edit.start.p);
          }
          draw.emit();
        }
      } else if (S.drag) {
        S.view.offset = S.drag.off + Math.round((e.clientX - S.drag.x) / plotCW());
        if (!P.current.settings.autoScale && S.drag.man && L) { const u = ((S.drag.man.hi - S.drag.man.lo) / (L.hp - 20)) * (e.clientY - S.drag.y); S.manual = { lo: S.drag.man.lo + u, hi: S.drag.man.hi + u }; }
      } else if (L) {
        if (h.x > L.pw && h.y < L.avail) cv.style.cursor = 'ns-resize';
        else if (draw.tool !== 'cursor') cv.style.cursor = 'crosshair';
        else if (hitLine(h.x, h.y)) cv.style.cursor = 'ns-resize';
        else { const hd = hitDraw(h.x, h.y); cv.style.cursor = hd ? (hd.h.kind === 'handle' ? 'pointer' : hd.d.locked ? 'default' : 'move') : 'crosshair'; }
      }
      invalidate();
    };

    const alertNear = (x: number, y: number) => {
      const L = S.LY; if (!L || !P.current.settings.overlay.alerts || x >= L.pw || y > L.hp) return null;
      return draw.alerts.filter(a => a.sym === feed.fs.sym).find(a => Math.abs(L.Y(a.price) - y) <= 7) ?? null;
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      setMenu(null); setAlertPop(null);
      cv.setPointerCapture(e.pointerId);
      const { x, y } = rel(e), L = S.LY; if (!L) return;
      setTxt(null);
      // price axis: drag to scale
      if (x > L.pw && y < L.avail) { S.axis = { y0: y, lo: L.lo, hi: L.hi }; S.manual = { lo: L.lo, hi: L.hi }; if (P.current.settings.autoScale) P.current.setSettings({ autoScale: false }); S.view.follow = false; return; }
      const tool = draw.tool;
      if (tool === 'alert') { if (y < L.hp) { const px = L.priceAt(y), cur = feed.mkt.price ?? feed.candles[L.n - 1].c; draw.addAlert(feed.fs.sym, Number(px.toFixed(feed.fs.dec)), cur); P.current.store.note('alert', `Alert set · ${feed.fs.sym} at ${fmt(px, feed.fs.dec)}`, `Fires when price crosses ${fmt(px, feed.fs.dec)} (now ${fmt(cur, feed.fs.dec)})`, feed.fs.sym); if (!draw.stay) draw.setTool('cursor'); } return; }
      if (tool === 'measure') { const i = idxAt(x), p = L.priceAt(y); S.measure = { i0: i, p0: p, i1: i, p1: p, live: true }; invalidate(); return; }
      if (tool !== 'cursor') {
        if (y > L.hp) return;
        if (S.creating) { advance(x, y, e); return; }
        const pos = toPt(x, y, true, e.metaKey || e.ctrlKey), n = toolOf(tool).pts;
        draw.snap();
        const d = newDrawing(tool as DrawType, feed.fs.sym, pos, draw.newId(), draw.style, feed.tf.sec * 1000);
        draw.addNoSnap(d);
        if (tool === 'brush') { S.brushing = true; return; }
        if (n <= 1) { finishCreate(d); return; }
        S.creating = { id: d.id, idx: 1, down: { x, y } };
        return;
      }
      // cursor tool: clicking an alert line offers to delete it
      const an = alertNear(x, y);
      if (an) { setAlertPop({ id: an.id, x, y, w: S.W, h: S.H, price: an.price }); return; }
      const hl = hitLine(x, y);
      if (hl) { S.lineDrag = { id: hl.p.id, k: hl.k === 'new' ? 'tp' : hl.k, val: hl.k === 'new' ? null : hl.p[hl.k], y0: y, fromEntry: hl.k === 'new' }; return; }
      const hd = hitDraw(x, y);
      if (hd) {
        draw.select(hd.d.id);
        if (!hd.d.locked) { draw.snap(); S.edit = { id: hd.d.id, kind: hd.h.kind, i: hd.h.kind === 'handle' ? hd.h.i : 0, start: toPt(x, y, false), orig: hd.d.pts.map(q => ({ ...q })) }; }
        return;
      }
      if (draw.selected != null) draw.select(null);
      if (e.shiftKey) { const i = idxAt(x), p = L.priceAt(y); S.measure = { i0: i, p0: p, i1: i, p1: p, live: true }; invalidate(); return; }
      S.measure = null; S.view.follow = false; S.drag = { x: e.clientX, y: e.clientY, off: S.view.offset, man: S.manual ? { ...S.manual } : null }; cv.style.cursor = 'grabbing';
    };

    const onUp = (e: PointerEvent) => {
      const { x, y } = rel(e), ld = S.lineDrag;
      if (ld) {
        const p = posOf().find(q => q.id === ld.id), v = ld.val == null ? null : Number(ld.val.toFixed(feed.fs.dec));
        S.lineDrag = null;
        if (p && v != null && v !== p[ld.k]) {
          const gap = (v - (feed.mkt.price ?? p.entry)) * dirOf(p.side);
          if (ld.k === 'tp' ? gap <= 0 : gap >= 0) P.current.store.toast(`Price has already passed that ${ld.k.toUpperCase()} level`, 'bad');
          else { P.current.store.setLevel(p.id, ld.k, v); P.current.store.toast(`${ld.k.toUpperCase()} set at ${fmt(v, feed.fs.dec)}`, 'good'); }
        }
      }
      if (S.measure) { S.measure.live = false; if (draw.tool === 'measure' && !draw.stay) draw.setTool('cursor'); }
      if (S.creating && Math.hypot(x - S.creating.down.x, y - S.creating.down.y) > 6) advance(x, y, e);   // drag-to-draw: release places the point
      if (S.brushing) { S.brushing = false; const d = draw.get(draw.selected); if (d) { if (d.pts.length < 2) draw.removeSilent(d.id); else finishCreate(d); } }
      if (S.edit) { S.edit = null; draw.touch(); }
      S.axis = null; S.drag = null; cv.style.cursor = 'crosshair'; invalidate();
    };
    const onLeave = () => { if (!S.drag) { S.hover = null; invalidate(); } };
    let panRest = 0;
    function zoom(factor: number, x?: number) {
      const L = S.LY, v = S.view, most = clamp(Math.round(feed.candles.length * 1.2), 400, MAX_BARS);
      // zooming out past the oldest candle loads more of them
      if (factor > 1 && v.visible * factor > feed.candles.length - v.offset && feed.candles.length) feed.loadBack(feed.candles[0].t - v.visible * feed.tf.sec * 1000);
      const next = clamp(Math.round(v.visible * factor), 20, most);
      // when scrolled back, keep the candle under the cursor still; at the live edge, stay pinned to it
      if (L && x != null && v.offset !== 0) {
        const idx = x / L.cw - 0.5 + L.start, cw = (S.W - AX) / (next + 6);
        v.offset = Math.round(L.n - 1 - (idx - (x / cw - 0.5) + next - 1));
      }
      v.visible = next; v.follow = false; invalidate();
    }
    function pan(bars: number) { S.view.follow = false; S.view.offset += bars; invalidate(); }
    const onWheel = (e: WheelEvent) => {
      e.preventDefault(); setMenu(null);
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { panRest -= e.deltaX / plotCW(); const bars = Math.trunc(panRest); panRest -= bars; if (bars) pan(bars); return; }
      if (e.deltaY) zoom(e.deltaY > 0 ? 1.12 : 0.89, rel(e).x);
    };
    const onMenu = (e: MouseEvent) => {
      e.preventDefault(); const { x, y } = rel(e), L = S.LY; if (!L || x >= L.pw || y > L.hp) { setMenu(null); return; }
      const an = alertNear(x, y); setAlertPop(null);
      setMenu({ x, y, w: S.W, h: S.H, price: Number(L.priceAt(y).toFixed(feed.fs.dec)), pt: toPt(x, y, true), alert: an ? { id: an.id, price: an.price } : undefined });
    };
    const onDbl = (e: MouseEvent) => {
      const { x, y } = rel(e), L = S.LY; if (!L) return;
      if (x > L.pw) { P.current.setSettings({ autoScale: true }); return; }
      const hd = hitDraw(x, y);
      if (hd && hd.d.type === 'text') { const q = L.d.pt(hd.d.pts[0]); setTxt({ id: hd.d.id, x: q.x, y: q.y, value: hd.d.text ?? '' }); return; }
      if (hd) return;
      if (INSIDE_TFS.includes(feed.tf.k)) {
        const c = feed.candles[Math.round(idxAt(x))];
        if (c && y >= L.Y(c.h) - 8 && y <= L.Y(c.l) + 8) { setInside(c.t); return; }
      }
      resetView();
    };
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (el && (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable)) return;
      if (P.current.active === false) return;
      onMods(e);
      // e.code, because Option changes the typed character on macOS
      const alt = e.altKey && !e.metaKey && !e.ctrlKey ? ALT_TOOLS[e.code] : undefined;
      if (alt) { e.preventDefault(); draw.setTool(alt); invalidate(); return; }
      const mod = e.metaKey || e.ctrlKey;
      if (!mod && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); pan((e.key === 'ArrowLeft' ? 1 : -1) * Math.max(1, Math.round(S.view.visible * 0.1))); }
      else if (!mod && (e.key === '+' || e.key === '=')) zoom(0.89);
      else if (!mod && e.key === '-') zoom(1.12);
      else if (e.key === 'End') { e.preventDefault(); goLatest(); }
      else if (e.key === 'Escape') {
        setMenu(null);
        if (S.creating) { draw.removeSilent(S.creating.id); S.creating = null; }
        if (S.measure) S.measure = null;
        if (draw.tool !== 'cursor') draw.setTool('cursor'); else draw.select(null);
        invalidate();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && draw.selected != null) { const d = draw.get(draw.selected); if (d && !d.locked) { draw.remove(d.id); e.preventDefault(); } }
      else if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) draw.redo(); else draw.undo(); }
      else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); draw.redo(); }
      else if (mod && e.key.toLowerCase() === 'd' && draw.selected != null) { e.preventDefault(); draw.clone(draw.selected); }
    };
    // pressing or releasing a modifier mid-draw updates the shape without moving the mouse
    const onMods = (e: KeyboardEvent) => {
      if (last && (S.creating || S.edit) && (e.key === 'Shift' || e.key === 'Meta' || e.key === 'Control'))
        onMove({ ...last, shiftKey: e.shiftKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey });
    };
    window.addEventListener('keyup', onMods);
    cv.addEventListener('pointermove', onMove); cv.addEventListener('pointerdown', onDown);
    cv.addEventListener('pointerup', onUp); cv.addEventListener('pointercancel', onUp); cv.addEventListener('pointerleave', onLeave);
    cv.addEventListener('wheel', onWheel, { passive: false }); cv.addEventListener('dblclick', onDbl); cv.addEventListener('contextmenu', onMenu);
    window.addEventListener('keydown', onKey);
    const unTick = feed.onTickEvent(invalidate), unDraw = draw.subscribe(invalidate), unModel = modelStore.subscribe(invalidate);
    const clock = setInterval(invalidate, 1000);
    resize();
    return () => {
      ro.disconnect(); unTick(); unDraw(); unModel(); clearInterval(clock); window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onMods);
      cv.removeEventListener('pointermove', onMove); cv.removeEventListener('pointerdown', onDown); cv.removeEventListener('pointerup', onUp);
      cv.removeEventListener('pointercancel', onUp); cv.removeEventListener('pointerleave', onLeave); cv.removeEventListener('wheel', onWheel); cv.removeEventListener('dblclick', onDbl); cv.removeEventListener('contextmenu', onMenu);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feed, draw]);   // store is read through P: a parent may pass a new object on every render

  /* ---- HUD cards (React) ---- */
  const price = feed.mkt.price, dec = feed.fs.dec;
  const mine = props.positions.filter(p => p.sym === feed.fs.sym);
  const commitText = () => { if (txt) { draw.patch(txt.id, { text: txt.value.trim() || 'Text' }); setTxt(null); } };
  const pick = (fn: () => void) => () => { fn(); setMenu(null); };
  const addAt = (type: DrawType) => { if (!menu) return; draw.setTool('cursor'); draw.add(newDrawing(type, feed.fs.sym, menu.pt, draw.newId(), draw.style, feed.tf.sec * 1000)); };
  const alertHere = () => {
    if (!menu) return; const cur = feed.mkt.price ?? menu.price; draw.addAlert(feed.fs.sym, menu.price, cur);
    store.note('alert', `Alert set · ${feed.fs.sym} at ${fmt(menu.price, dec)}`, `Fires when price crosses ${fmt(menu.price, dec)} (now ${fmt(cur, dec)})`, feed.fs.sym);
    store.toast(`Alert set at ${fmt(menu.price, dec)}`, 'good');
  };
  const deleteAlert = (id: number, price: number) => {
    draw.removeAlert(id);
    store.note('alert', `Alert deleted · ${feed.fs.sym} at ${fmt(price, dec)}`, 'Removed from the chart', feed.fs.sym);
    store.toast(`Alert at ${fmt(price, dec)} deleted`, 'good');
  };
  const candleAt = (ts: number) => feed.candles.reduce((k, c, i) => (c.t <= ts + feed.tf.sec * 500 ? i : k), 0);
  const canTrade = feed.mkt.price != null && feed.mode !== 'connecting';
  return (
    <div id="chartBox" ref={boxRef}>
      <canvas id="chart" ref={cvRef} />
      <div id="legend" ref={legendRef} />
      <div id="focusBadge" ref={badgeRef} hidden onClick={() => { S.focusId = null; S.view.follow = false; invalidateRef.current(); }}>◎ Focused on trade · click to exit</div>
      <button id="latestBtn" ref={latestRef} hidden onClick={goLatest} title="Jump to the latest candle (End)">Latest ⇥</button>
      {menu && <div className="ctxmenu" style={{ left: Math.max(4, Math.min(menu.x, menu.w - 220)), top: Math.max(4, Math.min(menu.y, menu.h - 310)) }} onContextMenu={e => e.preventDefault()}>
        {INSIDE_TFS.includes(feed.tf.k) && feed.mode === 'live' && <button onClick={pick(() => { const c = feed.candles[candleAt(menu.pt.t)]; if (c) setInside(c.t); })}><span>🔍 Look inside this candle</span></button>}
        {menu.alert && <button onClick={pick(() => deleteAlert(menu.alert!.id, menu.alert!.price))}><span>🗑 Delete alert at</span><b>{fmt(menu.alert.price, dec)}</b></button>}
        <button onClick={pick(alertHere)}><span><BellIcon size={13} /> Alert at</span><b>{fmt(menu.price, dec)}</b></button>
        <button onClick={pick(() => addAt('hline'))}><span>Horizontal line here</span></button>
        <button onClick={pick(() => addAt('longpos'))}><span>Plan a long from here</span></button>
        <button onClick={pick(() => addAt('shortpos'))}><span>Plan a short from here</span></button>
        <hr />
        <button onClick={pick(() => { navigator.clipboard?.writeText(String(menu.price)).then(() => store.toast('Price copied', 'good'), () => store.toast('Could not copy', 'bad')); })}><span>Copy price</span></button>
        <button onClick={pick(resetView)}><span>Reset view</span><span className="kbd">R</span></button>
        {draw.forSym(feed.fs.sym).length > 0 && <button onClick={pick(() => draw.clearSym(feed.fs.sym))}><span>Remove all drawings ({draw.forSym(feed.fs.sym).length})</span></button>}
        {props.onSettings && <button onClick={pick(props.onSettings)}><span>Settings…</span></button>}
      </div>}
      {alertPop && <div className="ctxmenu" style={{ left: Math.max(4, Math.min(alertPop.x + 8, alertPop.w - 230)), top: Math.max(4, Math.min(alertPop.y + 8, alertPop.h - 110)) }} role="dialog" aria-label="Price alert">
        <div className="alpop"><span><BellIcon size={13} /> Alert</span><b>{fmt(alertPop.price, dec)}</b></div>
        <button onClick={() => { deleteAlert(alertPop.id, alertPop.price); setAlertPop(null); }}><span>🗑 Delete alert</span></button>
        <button onClick={() => setAlertPop(null)}><span>Keep it</span></button>
      </div>}
      <div id="instant" hidden={props.compact}>
        <button className="l" disabled={!canTrade} onClick={() => props.onInstant('long')} title="Open a long at market, with no stop loss or take profit">Long</button>
        <button className="s" disabled={!canTrade} onClick={() => props.onInstant('short')} title="Open a short at market, with no stop loss or take profit">Short</button>
        <label title="Margin in USD">$<input type="number" min={1} step={1} value={props.margin} onChange={e => props.setMargin(e.target.value)} /></label>
        <label title="Leverage"><input type="number" min={1} max={50} value={props.leverage} onChange={e => { const n = Math.round(+e.target.value); if (n >= 1 && n <= 50) props.setLev(n); }} />x</label>
        {INSIDE_TFS.includes(feed.tf.k) && feed.mode === 'live' && <button className="look" onClick={() => setInside(inside == null ? feed.candles[feed.candles.length - 1]?.t ?? null : null)} title="Trades and waiting orders inside the candle. Double-click any candle to open that one.">🔍 Inside</button>}
      </div>
      {inside != null && feed.mode === 'live' && <InsideCandle feed={feed} t={inside} onClose={() => setInside(null)} />}
      <div id="hud">
        {mine.map(p => {
          const pnl = price == null ? 0 : upnl(p, price);
          const fav = price == null ? 0 : (price - p.entry) * dirOf(p.side);
          const both = p.tp && p.sl;
          const pg = both && price != null ? clamp((price - (p.sl as number)) / ((p.tp as number) - (p.sl as number)), 0, 1) : 0;
          const t2 = !both ? '' : fav >= 0 ? `${Math.min(100, Math.round((fav / Math.abs((p.tp as number) - p.entry)) * 100))}% to TP` : `${Math.min(100, Math.round((-fav / Math.abs(p.entry - (p.sl as number))) * 100))}% to SL`;
          return (
            <div key={p.id} className={`pcard ${p.side}`} onClick={() => startFocus(p.id)}>
              <div className="t"><span className={p.side}>{p.side === 'long' ? '▲ LONG' : '▼ SHORT'} {p.lev}x</span><span className={pnl >= 0 ? 'up' : 'dn'}>{sgn(pnl)} ({((pnl / p.margin) * 100).toFixed(1)}%)</span></div>
              {both ? <><div className="bar"><i style={{ left: pg * 100 + '%' }} /></div><div className="lb"><span>SL {fmt(p.sl, dec)}</span><span>{t2}</span><span>TP {fmt(p.tp, dec)}</span></div></>
                    : <div className="lb"><span>Entry {fmt(p.entry, dec)}</span></div>}
              <div className="ac" onClick={e => e.stopPropagation()}>
                {p.sl != null && <button className="mini" title="Remove the stop loss" onClick={() => store.setLevel(p.id, 'sl', null)}>✕ SL</button>}
                {p.tp != null && <button className="mini" title="Remove the take profit" onClick={() => store.setLevel(p.id, 'tp', null)}>✕ TP</button>}
                <button className="mini" onClick={() => startFocus(p.id)}>◎ Focus</button>
                <button className="mini" onClick={() => store.close(p.id, 'Manual')}>Close</button>
              </div>
              {store.closePart && <div className="part" onClick={e => e.stopPropagation()}>
                <span>Close now</span>{[25, 50, 75].map(n => <button key={n} className="mini" title={`Close ${n}% at market and keep the rest open`} onClick={() => store.closePart!(p.id, n)}>{n}%</button>)}
              </div>}
              {store.setTpPct && p.tp != null && <div className="part" onClick={e => e.stopPropagation()}>
                <span>At TP close</span>{[25, 50, 75, 100].map(n => <button key={n} className={'mini' + ((p.tpPct ?? 100) === n ? ' on' : '')} aria-pressed={(p.tpPct ?? 100) === n} onClick={() => store.setTpPct!(p.id, n)}>{n}%</button>)}
              </div>}
              {p.booked != null && <div className="lb"><span>Already booked</span><b className={p.booked >= 0 ? 'up' : 'dn'}>{sgn(p.booked)}</b></div>}
            </div>
          );
        })}
      </div>
      {txt && <input className="txtEdit" autoFocus style={{ left: txt.x, top: txt.y - 14 }} value={txt.value} placeholder="Type a note…"
        onChange={e => setTxt({ ...txt, value: e.target.value })} onBlur={commitText} onKeyDown={e => { if (e.key === 'Enter') commitText(); if (e.key === 'Escape') setTxt(null); e.stopPropagation(); }} />}
      {props.children}
    </div>
  );
});
export default Chart;
