// The trade analyst: fixed rules read public candles and describe what is there. No AI model and no key,
// so every sentence can be traced to a number. It describes the past and present; it does not predict.
import { FEE, TFS, futOf, type FutSym, type Tf } from './config';
import { liqPrice, upnl } from './engine';
import { fmt, sgn } from './format';
import { loadHistory } from './history';
import { DEFAULT_PARAMS, computeAll, srLevels, type IndSet } from './indicators';
import { driversFor } from './tradingGuide';
import type { NewsResult } from './news';
import type { Account, Candle, Closed, Position, Side } from './types';

export const DISCLAIMER = 'Rule-based reading of public candles for practice. These rules are untested as a way to make money: it is not advice and not a prediction.';

const HIGHER: Record<string, string> = { '1m': '15m', '3m': '15m', '5m': '1h', '15m': '1h', '30m': '4h', '1h': '4h', '4h': '1D', '6h': '1D' };
const tfByKey = (k: string) => TFS.find(t => t.k === k)!;

export interface Swing { i: number; price: number; type: 'high' | 'low' }
/** Turning points: a high (low) with `side` lower highs (higher lows) on both sides. */
export function swings(cs: Candle[], side = 3): Swing[] {
  const out: Swing[] = [];
  for (let i = side; i < cs.length - side; i++) {
    let high = true, low = true;
    for (let j = i - side; j <= i + side; j++) { if (j !== i && cs[j].h >= cs[i].h) high = false; if (j !== i && cs[j].l <= cs[i].l) low = false; }
    if (high) out.push({ i, price: cs[i].h, type: 'high' });
    if (low) out.push({ i, price: cs[i].l, type: 'low' });
  }
  return out;
}

export interface Read {
  fs: FutSym; tf: Tf; source: string;
  cs: Candle[]; I: IndSet;          // closed candles only, so nothing here changes while a candle forms
  live?: Candle;                    // the one still forming
  price: number; rsi: number; rsiBefore: number; atr: number; volRatio: number | null;
  highs: Swing[]; lows: Swing[];
  trend: 'up' | 'down' | 'sideways';
  higher: { tf: string; trend: 'up' | 'down' | 'sideways' } | null;
  divergence: 'bullish' | 'bearish' | null;
  pattern: string;
  support: number | null; resistance: number | null;
}

async function candlesFor(fs: FutSym, tf: Tf, want = 600): Promise<{ candles: Candle[]; source: string }> {
  if (!fs.yahoo) return loadHistory(fs, tf, undefined, want);
  const r = await fetch(`/api/market?symbol=${encodeURIComponent(fs.yahoo)}&sec=${tf.sec}`), d = await r.json();
  if (!r.ok || !d.candles) throw new Error('no data');
  return { candles: (d.candles as Candle[]).slice(-600), source: 'Yahoo Finance, may be delayed' };
}

/** Higher highs and higher lows is an uptrend, lower both is a downtrend, anything else is sideways. */
function trendOf(highs: Swing[], lows: Swing[]): Read['trend'] {
  const [h1, h2] = highs.slice(-2), [l1, l2] = lows.slice(-2);
  if (!h2 || !l2) return 'sideways';
  return h2.price > h1.price && l2.price > l1.price ? 'up' : h2.price < h1.price && l2.price < l1.price ? 'down' : 'sideways';
}

function patternOf(cs: Candle[]): string {
  const c = cs[cs.length - 1], p = cs[cs.length - 2], range = c.h - c.l, body = Math.abs(c.c - c.o);
  if (!range) return 'a flat candle';
  if (c.h <= p.h && c.l >= p.l) return 'an inside candle (the range is tightening)';
  if (c.c > c.o && p.c < p.o && c.c >= p.o && c.o <= p.c) return 'a bullish engulfing candle';
  if (c.c < c.o && p.c > p.o && c.c <= p.o && c.o >= p.c) return 'a bearish engulfing candle';
  if (Math.min(c.o, c.c) - c.l > range * 0.6) return 'a long lower wick (buyers pushed it back up)';
  if (c.h - Math.max(c.o, c.c) > range * 0.6) return 'a long upper wick (sellers pushed it back down)';
  if (body > range * 0.7) return c.c > c.o ? 'a strong green candle' : 'a strong red candle';
  return 'an ordinary candle with no clear signal';
}

/** Price at the last two swings against RSI there. Disagreement often means the move is tiring. */
function divergenceOf(highs: Swing[], lows: Swing[], rsi: (number | null)[], n: number): Read['divergence'] {
  const check = (s: Swing[], sign: 1 | -1) => {
    const [a, b] = s.slice(-2);
    if (!b || n - b.i > 30 || rsi[a.i] == null || rsi[b.i] == null) return false;   // only recent ones matter
    return sign * (b.price - a.price) > 0 && sign * (rsi[b.i]! - rsi[a.i]!) < 0;
  };
  return check(highs, 1) ? 'bearish' : check(lows, -1) ? 'bullish' : null;
}

/** Read one set of closed candles. `price` is the latest trade, which may be in a newer, unfinished candle. */
export function readCandlesAt(fs: FutSym, tf: Tf, source: string, cs: Candle[], price: number): Read | null {
  if (cs.length < 60) return null;
  const I = computeAll(cs, tf.sec, DEFAULT_PARAMS), n = cs.length - 1, s = swings(cs);
  const highs = s.filter(x => x.type === 'high'), lows = s.filter(x => x.type === 'low');
  const rsi = I.rsi[n], atr = I.atr[n];
  if (rsi == null || !atr) return null;
  const vol = cs.slice(-21, -1).reduce((a, c) => a + c.v, 0) / 20;
  const levels = srLevels(cs, Math.max(0, n - 300), n, atr * 0.5);
  const above = [...levels.map(l => l.price), ...highs.slice(-5).map(x => x.price)].filter(v => v > price);
  const below = [...levels.map(l => l.price), ...lows.slice(-5).map(x => x.price)].filter(v => v < price);
  return {
    fs, tf, source, cs, I, price, rsi, rsiBefore: I.rsi[n - 5] ?? rsi, atr, volRatio: vol ? cs[n].v / vol : null,
    highs, lows, trend: trendOf(highs, lows), higher: null, divergence: divergenceOf(highs, lows, I.rsi, n), pattern: patternOf(cs),
    resistance: above.length ? Math.min(...above) : null, support: below.length ? Math.max(...below) : null,
  };
}

/** Load a market's candles and read them, with the trend one step up. */
export async function readMarket(sym: string, tfKey: string): Promise<Read> {
  const fs = futOf(sym), tf = tfByKey(tfKey), up = HIGHER[tf.k];
  const [now, big] = await Promise.all([candlesFor(fs, tf), up ? candlesFor(fs, tfByKey(up)).catch(() => null) : null]);
  const all = now.candles, read = readCandlesAt(fs, tf, now.source, all.slice(0, -1), all[all.length - 1]?.c);
  if (!read) throw new Error('not enough candles');
  read.live = all[all.length - 1];
  if (up && big) { const s = swings(big.candles.slice(0, -1)); read.higher = { tf: up, trend: trendOf(s.filter(x => x.type === 'high'), s.filter(x => x.type === 'low')) }; }
  return read;
}

/** The newest price, from the same source as the chart, for filling a practice order. */
export async function latestPrice(sym: string): Promise<number> {
  const { candles } = await candlesFor(futOf(sym), tfByKey('1m'), 5), last = candles[candles.length - 1];
  if (!last) throw new Error('no price');
  return last.c;
}

/** Stop just past the last swing and a target at twice that risk. The stop is always kept well inside liquidation. */
export function tradeLevels(r: Read, side: Side, price: number, lev: number) {
  const d = side === 'long' ? 1 : -1, swing = [...(side === 'long' ? r.lows : r.highs)].reverse().find(x => d * (price - x.price) > 0);
  const want = swing ? d * (price - swing.price) + r.atr * 0.2 : r.atr * 1.5;
  const risk = Math.min(Math.max(want, r.atr * 0.8), r.atr * 3, Math.abs(price - liqPrice(side, price, lev)) * 0.8);   // a stop further than 3 ATR puts the target out of reach
  const round = (v: number) => Number(v.toFixed(r.fs.dec));
  return { sl: round(price - d * risk), tp: round(price + d * risk * 2) };
}

/* ---------------- words ---------------- */
export interface Section { title: string; lines: string[]; table?: string[][]; links?: { text: string; href: string }[] }   // table: first row is the header

/** An answer as Markdown, so it can be shown formatted and copied as text. */
export function toMarkdown(parts: Section[]): string {
  const cell = (c: string) => c.replace(/\|/g, '\\|');
  const row = (r: string[]) => `| ${r.map(cell).join(' | ')} |`;
  return parts.map(s => [
    `### ${s.title}`,
    ...s.lines.map(l => `- ${l}`),
    ...(s.table ? ['', row(s.table[0]), row(s.table[0].map(() => '---')), ...s.table.slice(1).map(row)] : []),
    ...(s.links ?? []).map(l => `- [${l.text.replace(/[\[\]]/g, '')}](${l.href.replace(/\)/g, '%29').replace(/\s/g, '%20')})`),
  ].join('\n')).join('\n\n');
}

/** What the small Long / Short picture needs. */
export interface Preview { side: Side; entry: number; sl: number; tp: number; dec: number; bars: number[][] }
export function previewOf(r: Read, side: Side, lev: number, entry = r.price): Preview {
  return { side, entry, ...tradeLevels(r, side, entry, lev), dec: r.fs.dec, bars: r.cs.slice(-40).map(c => [c.o, c.h, c.l, c.c]) };
}
export type Topic = 'full' | 'trend' | 'rsi' | 'action' | 'swings' | 'levels' | 'plan' | 'indicators' | 'size' | 'fundamentals' | 'performance';

const px = (r: Read, v: number | null) => (v == null ? '—' : fmt(v, r.fs.dec));
const away = (r: Read, v: number) => `${(Math.abs(v - r.price) / r.atr).toFixed(1)} ATR away`;

function trendSection(r: Read): Section {
  const n = r.cs.length - 1, e1 = r.I.e1[n], e2 = r.I.e2[n], ma = r.I.ma[n], h = r.I.macd.h[n];
  const word = { up: 'Uptrend: higher highs and higher lows', down: 'Downtrend: lower highs and lower lows', sideways: 'Sideways: the swings do not agree' };
  const lines = [`**${word[r.trend]}** on ${r.tf.k}.`];
  if (r.higher) lines.push(`One step up (${r.higher.tf}): ${r.higher.trend}.`);
  if (e1 != null && e2 != null) lines.push(`EMA 20 is ${e1 > e2 ? 'above' : 'below'} EMA 50${ma != null ? `; price is ${r.price > ma ? 'above' : 'below'} the 200 average` : ''}.`);
  if (h != null) lines.push(`MACD histogram is ${h > 0 ? 'positive' : 'negative'}; price is ${r.price > r.I.vwap[n] ? 'above' : 'below'} VWAP.`);
  return { title: 'Trend', lines };
}
function rsiSection(r: Read): Section {
  const zone = r.rsi >= 70 ? 'overbought: the move is stretched' : r.rsi <= 30 ? 'oversold: the drop is stretched' : r.rsi >= 55 ? 'buyers have the edge' : r.rsi <= 45 ? 'sellers have the edge' : 'neutral';
  const lines = [`RSI 14 is **${r.rsi.toFixed(1)}** (${zone}).`, `It was ${r.rsiBefore.toFixed(1)} five candles ago, so momentum is ${r.rsi > r.rsiBefore + 2 ? 'rising' : r.rsi < r.rsiBefore - 2 ? 'falling' : 'flat'}.`];
  lines.push(r.divergence ? `${r.divergence === 'bullish' ? 'Bullish' : 'Bearish'} divergence: price made a new ${r.divergence === 'bullish' ? 'low' : 'high'} but RSI did not.` : 'No recent divergence.');
  return { title: 'RSI and momentum', lines };
}
function actionSection(r: Read): Section {
  const lines = [`The last closed candle is ${r.pattern}.`, `A typical candle moves ${px(r, r.atr)} (ATR, ${((r.atr / r.price) * 100).toFixed(2)}%).`];
  if (r.volRatio != null) lines.push(`Volume on that candle was ${r.volRatio.toFixed(1)}× the recent average${r.volRatio > 1.5 ? ' (heavy)' : r.volRatio < 0.6 ? ' (thin)' : ''}.`);
  return { title: 'Price action', lines };
}
function swingSection(r: Read): Section {
  const list = (s: Swing[]) => s.slice(-3).map(x => px(r, x.price)).join(' → ') || 'none yet';
  return { title: 'Swing highs and lows', lines: [`Highs: ${list(r.highs)}`, `Lows: ${list(r.lows)}`] };
}
function levelSection(r: Read): Section {
  const row = (name: string, v: number | null) => [name, px(r, v), v == null ? 'none in the loaded candles' : away(r, v)];
  return { title: 'Levels', lines: [], table: [['Level', 'Price', 'Distance'], row('Resistance', r.resistance), row('Support', r.support)] };
}
/** How a long and a short would be laid out from here, with the same stop and target a one-click order uses. */
function planSection(r: Read): Section {
  const make = (side: Side) => {
    const d = side === 'long' ? 1 : -1, { sl, tp } = tradeLevels(r, side, r.price, 5), wall = side === 'long' ? r.resistance : r.support;
    return [side === 'long' ? 'Long' : 'Short', px(r, sl), px(r, tp), wall != null && d * (tp - wall) > 0 ? `${px(r, wall)} is in the way` : 'clear'];
  };
  return { title: 'If you were practising an entry here', lines: ['Neither is a call to trade. Skipping is a valid choice.'], table: [['Side', 'Stop', '2R target', 'Path'], make('long'), make('short')] };
}

function indicatorSection(r: Read): Section {
  const n = r.cs.length - 1, I = r.I, lines: string[] = [];
  const k = I.stoch.k[n], up = I.bb.u[n], lo = I.bb.l[n], h = I.macd.h[n], h0 = I.macd.h[n - 3];
  if (h != null && h0 != null) lines.push(`MACD histogram ${h > 0 ? 'above' : 'below'} zero and ${Math.abs(h) > Math.abs(h0) ? 'growing' : 'shrinking'}.`);
  if (I.st.dir[n]) lines.push(`Supertrend points ${I.st.dir[n] > 0 ? 'up' : 'down'}.`);
  if (k != null) lines.push(`Stochastic ${k.toFixed(0)}${k >= 80 ? ' (stretched up)' : k <= 20 ? ' (stretched down)' : ''}.`);
  if (up != null && lo != null) {
    const widths: number[] = [];
    for (let i = Math.max(0, n - 100); i < n; i++) { const u = I.bb.u[i], l = I.bb.l[i]; if (u != null && l != null) widths.push(u - l); }
    const tight = widths.length > 20 && widths.filter(w => w < up - lo).length / widths.length < 0.2;
    lines.push(`Price is ${r.price > up ? 'above the upper' : r.price < lo ? 'below the lower' : 'inside the'} Bollinger band${tight ? '; the bands are unusually narrow (a squeeze)' : ''}.`);
  }
  return { title: 'Indicators', lines };
}
/** Pullback levels of the last swing, from its low to its high (or the other way round). */
function fibSection(r: Read): Section {
  const h = r.highs[r.highs.length - 1], l = r.lows[r.lows.length - 1];
  if (!h || !l) return { title: 'Fibonacci pullback', lines: ['Not enough swings yet.'] };
  const up = h.i > l.i, size = h.price - l.price, at = (f: number) => px(r, up ? h.price - size * f : l.price + size * f);
  return { title: `Fibonacci pullback of the last ${up ? 'rise' : 'fall'}`, lines: [`38%: ${at(0.382)} · 50%: ${at(0.5)} · 62%: ${at(0.618)}`] };
}
/** How large a position would be for a 1% risk, with the stop past a swing (or 1.5 ATR away). */
function sizeSection(r: Read, acct: Account): Section {
  const risk = acct.wallet * 0.01;
  if (!(risk > 0)) return { title: 'Position size', lines: ['The practice balance is empty, so there is nothing to size.'] };
  const lines = [`1% of your $${fmt(acct.wallet, 2)} balance is $${fmt(risk, 2)}.`];
  for (const side of ['long', 'short'] as const) {
    const d = side === 'long' ? 1 : -1, swing = [...(side === 'long' ? r.lows : r.highs)].reverse().find(x => d * (r.price - x.price) > r.atr * 0.5);
    const stop = swing ? swing.price - d * r.atr * 0.2 : r.price - d * r.atr * 1.5, perUnit = Math.abs(r.price - stop) + FEE * (r.price + stop);
    const size = (risk / perUnit) * r.price;
    lines.push(`${side === 'long' ? 'Long' : 'Short'} with a stop at ${px(r, stop)}: position of $${fmt(size, 2)}, which is $${fmt(size / 5, 2)} margin at 5x.`);
  }
  lines.push('Fees are included. Price can gap past a stop and cost more.');
  return { title: 'Position size at 1% risk', lines };
}

/** What moves this market, and the latest headlines. Headlines are other people's words, unverified. */
export async function fundamentals(sym: string): Promise<Section[]> {
  const fs = futOf(sym), out: Section[] = [{ title: `What moves ${sym}`, lines: driversFor(fs) }];
  try {
    const d = (await (await fetch('/api/news')).json()) as NewsResult;
    const items = d.items.filter(n => (fs.cat === 'Crypto' || n.category === 'Macro' || n.category === 'Geopolitics') && /^https?:\/\//.test(n.link))
      .sort((a, b) => Number(b.high) - Number(a.high) || b.ts - a.ts).slice(0, 5);
    out.push({ title: fs.cat === 'Crypto' ? 'Recent crypto headlines' : 'Recent macro headlines', lines: [items.length ? 'Unverified, and not necessarily about this market.' : 'No matching headlines right now.'],
      links: items.map(n => ({ text: `${n.title} (${n.source})`, href: n.link })) });
  } catch { out.push({ title: 'Headlines', lines: ['News is not reachable right now.'] }); }
  if (fs.cat === 'Stocks') out.push({ title: 'Not covered', lines: ['I have no earnings, revenue or valuation figures. Check the company filings for those.'] });
  return out;
}

/** The habits your own closed trades show. */
export function performance(acct: Account): Section[] {
  // parts of one trade count as one trade, once its last part has closed
  const whole = new Map<number, Closed>(), open = new Set(acct.positions.map(p => p.id));
  for (const t of acct.history) {
    const id = t.of ?? t.id, had = whole.get(id);
    if (!open.has(id)) whole.set(id, had ? { ...had, net: had.net + t.net } : t);
  }
  const h = [...whole.values()];
  if (!h.length) return [{ title: 'Your trading', lines: ['No closed trades yet. Close a few practice trades and ask again.'] }];
  const wins = h.filter(t => t.net > 0), losses = h.filter(t => t.net <= 0), sum = (l: Closed[]) => l.reduce((s, t) => s + t.net, 0);
  const avgW = wins.length ? sum(wins) / wins.length : 0, avgL = losses.length ? -sum(losses) / losses.length : 0, lev = h.reduce((s, t) => s + t.lev, 0) / h.length;
  const side = (k: Side) => { const l = h.filter(t => t.side === k); return `${k}s: ${l.length}, ${sgn(sum(l))}`; };
  const notes: string[] = [];
  if (avgL > avgW && wins.length) notes.push('Your average loss is bigger than your average win. Cut losses at the planned stop and let targets work.');
  if (lev >= 15) notes.push(`Average leverage is ${lev.toFixed(0)}x. Lower leverage gives a trade room to be right.`);
  if (h.some(t => /liq/i.test(t.reason))) notes.push('At least one trade was liquidated. A stop before liquidation prevents that.');
  if (h.length < 30) notes.push(`${h.length} trades is too few to judge skill. Treat these figures as early.`);
  return [
    { title: 'Your trading so far', lines: [`${h.length} closed, ${Math.round((wins.length / h.length) * 100)}% won, total ${sgn(sum(h))} after fees.`,
      `Average win ${sgn(avgW)}, average loss ${sgn(-avgL)}.`, `Per trade on average: ${sgn(sum(h) / h.length)}.`, `${side('long')} · ${side('short')}.`] },
    { title: 'Habits to work on', lines: notes.length ? notes : ['Nothing stands out in these figures.'] },
  ];
}

/** How many of the plain checks point the same way as a side. */
export function checklist(r: Read, side: Side): { text: string; ok: boolean }[] {
  const d = side === 'long' ? 1 : -1, n = r.cs.length - 1, e1 = r.I.e1[n], e2 = r.I.e2[n], wall = side === 'long' ? r.resistance : r.support;
  const out = [
    { text: `${r.tf.k} swing structure goes your way`, ok: r.trend === (d > 0 ? 'up' : 'down') },
    ...(r.higher ? [{ text: `${r.higher.tf} trend goes your way`, ok: r.higher.trend === (d > 0 ? 'up' : 'down') }] : []),
    { text: 'EMA 20 / 50 goes your way', ok: e1 != null && e2 != null && d * (e1 - e2) > 0 },
    { text: 'RSI is on your side and not stretched', ok: d * (r.rsi - 50) > 0 && (d > 0 ? r.rsi < 70 : r.rsi > 30) },
    { text: 'No divergence against you', ok: r.divergence !== (d > 0 ? 'bearish' : 'bullish') },
    { text: 'At least 1.5 ATR of room to the next level', ok: wall == null || Math.abs(wall - r.price) / r.atr >= 1.5 },
  ];
  return out;
}

export type ChartTopic = Exclude<Topic, 'fundamentals' | 'performance'>;
export function sections(r: Read, topic: ChartTopic, acct: Account): Section[] {
  if (topic === 'size') return [sizeSection(r, acct)];
  const by = { trend: trendSection(r), rsi: rsiSection(r), action: actionSection(r), swings: swingSection(r), levels: levelSection(r), plan: planSection(r), indicators: indicatorSection(r) };
  if (topic === 'full') return [by.trend, by.rsi, by.indicators, by.action, by.swings, by.levels, fibSection(r), by.plan];
  return topic === 'levels' ? [by.levels, fibSection(r)] : [by[topic]];
}

/* ---------------- your trade ---------------- */
function checkSection(r: Read, side: Side, title: string): Section {
  const list = checklist(r, side);
  return { title: `${title}: ${list.filter(c => c.ok).length} of ${list.length} agree with a ${side}`, lines: list.map(c => `${c.ok ? '✓' : '✕'} ${c.text}`) };
}

/** An open trade: where it stands, what could go wrong with its stop and size, and whether the chart still agrees. */
export function reviewOpen(r: Read, p: Position, acct: Account): Section[] {
  const d = p.side === 'long' ? 1 : -1, pnl = upnl(p, r.price), risk = p.sl != null ? Math.abs(p.entry - p.sl) : null;
  const now = [`${p.side.toUpperCase()} ${p.lev}x from ${px(r, p.entry)}, price ${px(r, r.price)}: ${sgn(pnl)}${risk ? ` (${((d * (r.price - p.entry)) / risk).toFixed(2)}R)` : ''}.`,
    `Liquidation ${px(r, p.liq || liqPrice(p.side, p.entry, p.lev))}, ${away(r, p.liq)}.`];
  const fix: string[] = [];
  if (p.sl == null) fix.push('No stop loss. Decide where the idea is wrong and put a stop there.');
  else {
    const dist = Math.abs(p.entry - p.sl) / r.atr, lose = Math.max(0, -d * (p.sl - p.entry)) * p.size;
    now.push(`Stop ${px(r, p.sl)} is ${dist.toFixed(1)} ATR from entry; hitting it loses about ${sgn(-lose)}${acct.wallet > 0 ? ` (${((lose / acct.wallet) * 100).toFixed(1)}% of your balance)` : ''}.`);
    if (dist < 1 && lose > 0) fix.push('The stop is inside one typical candle, so ordinary noise can hit it.');
    if (acct.wallet > 0 && lose / acct.wallet > 0.02) fix.push('This risks more than 2% of the balance on one trade, a common practice limit.');
    const swing = (p.side === 'long' ? r.lows : r.highs).slice(-1)[0];
    if (swing && lose > 0 && d * (p.sl - swing.price) > 0) fix.push(`The stop sits before the last swing ${p.side === 'long' ? 'low' : 'high'} (${px(r, swing.price)}). Stops past a swing are harder to hit by accident.`);
  }
  if (p.tp == null) fix.push('No target. Without one it is easy to give the profit back.');
  else if (risk) {
    const rr = Math.abs(p.tp - p.entry) / risk;
    now.push(`Target ${px(r, p.tp)} is ${rr.toFixed(1)} times the risk.`);
    if (rr < 1.5) fix.push('The reward is small for the risk: under 1.5 to 1.');
  }
  if (p.lev >= 20) fix.push(`${p.lev}x leverage: a ${(100 / p.lev).toFixed(1)}% move against you is close to the whole margin.`);
  return [{ title: 'Your open trade', lines: now }, checkSection(r, p.side, 'The chart now'), { title: 'Worth fixing', lines: fix.length ? fix : ['Stop, target and size pass these checks.'] }, levelSection(r), rsiSection(r), indicatorSection(r), actionSection(r)];
}

/** A finished trade: what the chart showed when you got in, and how far it went each way. */
export function reviewClosed(r: Read, t: Closed): Section[] {
  const d = t.side === 'long' ? 1 : -1, open = t.openTs ?? null;
  const result = [`${t.side.toUpperCase()} ${t.lev}x, in ${px(r, t.entry)}, out ${px(r, t.exit)}: ${sgn(t.net)} after fees (${t.reason}).`];
  const before = open == null ? [] : r.cs.filter(c => c.t + r.tf.sec * 1000 <= open);
  const then = readCandlesAt(r.fs, r.tf, r.source, before, t.entry);
  const during = open == null ? [] : (r.live ? [...r.cs, r.live] : r.cs).filter(c => c.t + r.tf.sec * 1000 > open && c.t <= t.ts);
  if (!then || !during.length) return [{ title: 'Your closed trade', lines: [...result, open == null ? 'This trade has no saved entry time, so the chart at entry cannot be rebuilt.' : `The loaded ${r.tf.k} candles do not reach back to your entry. Try a longer timeframe.`] }];
  const best = d > 0 ? Math.max(...during.map(c => c.h)) : Math.min(...during.map(c => c.l));
  const worst = d > 0 ? Math.min(...during.map(c => c.l)) : Math.max(...during.map(c => c.h));
  result.push(`While it was open (whole ${r.tf.k} candles) price ran ${px(r, Math.abs(best - t.entry))} for you and ${px(r, Math.abs(t.entry - worst))} against you.`);
  const captured = d * (best - t.entry) > 0 ? (d * (t.exit - t.entry)) / (d * (best - t.entry)) : null;
  if (captured != null && captured > 0) result.push(`You kept ${Math.round(Math.min(1, captured) * 100)}% of the best move.`);
  return [{ title: 'Your closed trade', lines: result }, checkSection(then, t.side, 'At your entry'), rsiSection(then), swingSection(then)];
}

/* ---------------- the question ---------------- */
export interface Ask { topic: Topic; sym: string | null; tf: string | null }
const TOPICS: [Topic, RegExp][] = [
  ['performance', /performance|my trades|my trading|mistake|habit|win rate|journal/], ['fundamentals', /fundamental|news|headline|what moves|why.*(up|down|moving)/],
  ['size', /position siz|how much|how big|lot size/], ['indicators', /indicator|macd|bollinger|stoch|supertrend|squeeze/],
  ['rsi', /\brsi\b|momentum|overbought|oversold|diverg/], ['swings', /swing/], ['levels', /support|resist|level|fib|retrace/],
  ['plan', /plan|entry|enter|stop|target|long|short|buy|sell/], ['action', /price action|candle|pattern|volume|atr/], ['trend', /trend|direction|\bema\b|vwap/],
];
/** Pick the topic, market and timeframe out of a typed question. Anything unclear gets the full read. */
export function parseAsk(text: string, markets: { sym: string; name: string; extra?: boolean }[]): Ask {
  const t = text.toLowerCase(), words = t.split(/[^a-z0-9.\-]+/);
  const said = (name: string) => ` ${words.join(' ')} `.includes(` ${name.toLowerCase()} `);
  // the long list of coins includes ordinary words (UP, NEAR, SIGN), so those count only when typed as the ticker
  const typed = new Set(text.split(/[^A-Za-z0-9.\-]+/));
  const main = markets.filter(m => !m.extra);
  const sym = (main.find(m => said(m.sym)) ?? main.find(m => said(m.name) || said(m.name.split(' ')[0]))
    ?? markets.find(m => m.extra && ((m.sym.length > 1 && typed.has(m.sym)) || (m.name.length > 5 && said(m.name)))))?.sym ?? null;
  return {
    topic: TOPICS.find(([, re]) => re.test(t))?.[0] ?? 'full',
    sym, tf: TFS.find(x => words.includes(x.k.toLowerCase()))?.k ?? null,
  };
}
