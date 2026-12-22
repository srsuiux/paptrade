import { kvSet, kvRemove } from '@/lib/localdb';
// Gamified practice: yes/no price contracts on BTC-PERP and ETH-PERP, played as short lessons.
// Points, XP, hearts and streaks are a game. Nothing here is a real order, and the contract prices are a rough toy estimate, not advice.

export type GSym = 'BTC' | 'ETH';
export const GSYMS: Record<GSym, { name: string; deribit: string; coinbase: string; color: string; demoBase: number; dec: number }> = {
  BTC: { name: 'BTC-PERP', deribit: 'BTC-PERPETUAL', coinbase: 'BTC-USD', color: '#f7931a', demoBase: 100000, dec: 2 },
  ETH: { name: 'ETH-PERP', deribit: 'ETH-PERPETUAL', coinbase: 'ETH-USD', color: '#8e9bff', demoBase: 3600, dec: 2 },
};

export type Kind = 'updown' | 'strike' | 'range';
export interface Unit { id: string; title: string; sub: string; sym: GSym | 'mix'; kind: Kind; secs: number; color: string; tip: string[] }

export const ROUNDS = 4;        // calls per lesson
export const LESSONS = 4;       // lessons per unit
export const MAX_HEARTS = 5;
export const HEART_MS = 20 * 60 * 1000;   // one heart back every 20 minutes
export const START_POINTS = 1000;
export const QTYS = [1, 5, 10];

export const UNITS: Unit[] = [
  { id: 'u1', title: 'BTC-PERP: up or down', sub: 'Call the next move', sym: 'BTC', kind: 'updown', secs: 15, color: '#f7931a',
    tip: ['A contract pays 100 points if you are right and 0 if you are wrong.', 'Up or down starts near 50¢: a coin flip. Your edge is reading momentum.', 'If the price ends exactly where it started, you get your points back.'] },
  { id: 'u2', title: 'ETH-PERP: up or down', sub: 'Same game, a livelier coin', sym: 'ETH', kind: 'updown', secs: 30, color: '#8e9bff',
    tip: ['ETH often moves more than BTC in percent terms.', 'A longer window gives the price more time to wander from where it started.', 'Cash out early to lock in a gain, or to cut a loss before it reaches zero.'] },
  { id: 'u3', title: 'BTC-PERP: price strikes', sub: 'Will it close above the line?', sym: 'BTC', kind: 'strike', secs: 30, color: '#f7931a',
    tip: ['The price of YES is the market\u2019s guess at the chance, in cents. 70¢ means about 70%.', 'Cheap contracts pay more when they win, and they lose more often.', 'YES at 30¢ wins 70 points; NO at 70¢ wins only 30. The risk is the same story turned round.'] },
  { id: 'u4', title: 'ETH-PERP: price strikes', sub: 'One line to beat', sym: 'ETH', kind: 'strike', secs: 60, color: '#8e9bff',
    tip: ['Prices move while you decide: a good price can be gone in a second.', 'The further the line from the price, the closer its contract is to 0¢ or 100¢.', 'Being right at 90¢ earns little. Being wrong at 90¢ costs a lot.'] },
  { id: 'u5', title: 'Mixed: ranges', sub: 'Will it stay inside the band?', sym: 'mix', kind: 'range', secs: 60, color: '#19d3a2',
    tip: ['A range pays if the price ends between the two lines.', 'Quiet markets favor YES on a range. A breakout favors NO.', 'Volatility is the enemy of a narrow band.'] },
];
export const lessonId = (u: number, l: number) => `${UNITS[u].id}-${l}`;

/* ---------- player settings ---------- */

/** Call lengths a player can choose. 'auto' keeps each unit's own length (15s, 30s or 1 minute). */
export const DURATIONS = [15, 30, 60, 300] as const;
export type DurPref = 'auto' | (typeof DURATIONS)[number];
export type ChartKind = 'line' | 'candles' | 'ha';
export const CHART_KINDS: { v: ChartKind; label: string }[] = [{ v: 'line', label: 'Line' }, { v: 'candles', label: 'Candles' }, { v: 'ha', label: 'Heikin Ashi' }];
export const CANDLE_SIZES = [1, 5, 15, 60] as const;
export type CandlePref = 'auto' | (typeof CANDLE_SIZES)[number];
export const HIST_TFS = [{ k: '1m', sec: 60 }, { k: '5m', sec: 300 }, { k: '15m', sec: 900 }, { k: '1h', sec: 3600 }] as const;
export type HistTf = (typeof HIST_TFS)[number]['k'];
export interface Prefs { secs: DurPref; qty: number; sound: boolean; chart: ChartKind; candle: CandlePref; histTf: HistTf }
export const DEFAULT_PREFS: Prefs = { secs: 'auto', qty: 1, sound: true, chart: 'line', candle: 'auto', histTf: '5m' };
/** Candle size in seconds: Auto gives about 30 to 75 candles on screen for the call length. */
export const candleSecs = (p: Prefs, secs: number) => (p.candle !== 'auto' ? p.candle : secs <= 30 ? 1 : secs <= 60 ? 5 : 15);
export const callSecs = (u: Unit, p: Prefs) => (p.secs === 'auto' ? u.secs : p.secs);
/** 15s, 30s, 1m, 5m */
export const durShort = (secs: number) => (secs < 60 ? `${secs}s` : `${secs / 60}m`);
/** 15 seconds, 1 minute, 5 minutes */
export const durLong = (secs: number) => (secs < 60 ? `${secs} seconds` : secs === 60 ? '1 minute' : `${secs / 60} minutes`);
/** A countdown: 12 or 4:05 */
export const clock = (secs: number) => (secs < 60 ? String(secs) : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`);
function cleanPrefs(p: Partial<Prefs> | undefined): Prefs {
  const secs = p?.secs === 'auto' || (DURATIONS as readonly unknown[]).includes(p?.secs) ? (p!.secs as DurPref) : DEFAULT_PREFS.secs;
  const qty = QTYS.includes(p?.qty as number) ? (p!.qty as number) : DEFAULT_PREFS.qty;
  const chart = CHART_KINDS.some(k => k.v === p?.chart) ? (p!.chart as ChartKind) : DEFAULT_PREFS.chart;
  const candle = p?.candle === 'auto' || (CANDLE_SIZES as readonly unknown[]).includes(p?.candle) ? (p!.candle as CandlePref) : DEFAULT_PREFS.candle;
  const histTf = HIST_TFS.some(t => t.k === p?.histTf) ? (p!.histTf as HistTf) : DEFAULT_PREFS.histTf;
  return { secs, qty, sound: typeof p?.sound === 'boolean' ? p.sound : DEFAULT_PREFS.sound, chart, candle, histTf };
}

/* ---------- maths: chance that the price ends above a level ---------- */

function erf(x: number) {   // Abramowitz and Stegun 7.1.26
  const s = Math.sign(x); x = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return s * y;
}
const cdf = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));

/** Chance (0..1) that price S ends above K after t seconds, with volatility sig per square-root second (random walk, no drift). */
export function pAbove(S: number, K: number, sig: number, t: number) {
  if (t <= 0.05) return S > K ? 1 : S < K ? 0 : 0.5;
  return cdf(Math.log(S / K) / (sig * Math.sqrt(t)));
}

export interface Question {
  kind: Kind; sym: GSym; secs: number;
  lo: number | null;   // strike (up/down: set when you buy), or the bottom of a range
  hi: number | null;   // top of a range
  text: string;
}

/** Chance that YES wins now. */
export function yesChance(q: Question, S: number, sig: number, t: number) {
  if (q.kind === 'range' && q.lo != null && q.hi != null) return Math.max(0, pAbove(S, q.lo, sig, t) - pAbove(S, q.hi, sig, t));
  return pAbove(S, q.lo ?? S, sig, t);
}
/** Price in cents, 1 to 99, as a contract market would show it. */
export const cents = (p: number) => Math.max(1, Math.min(99, Math.round(p * 100)));

/** Did YES win at settlement? null means a tie (points back). */
export function yesWins(q: Question, final: number): boolean | null {
  if (q.kind === 'range' && q.lo != null && q.hi != null) return final > q.lo && final < q.hi;
  const k = q.lo ?? final;
  return final > k ? true : final < k ? false : null;
}

function niceStep(x: number) {
  const p = Math.pow(10, Math.floor(Math.log10(x))), m = x / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2.5 : m < 7.5 ? 5 : 10) * p;
}
const fmtK = (v: number) => '$' + v.toLocaleString('en-US', { maximumFractionDigits: 2 });

/** A new question for this unit, built around the price now. */
export function makeQuestion(u: Unit, prices: Record<GSym, number | null>, sigs: Record<GSym, number>, secs = u.secs): Question {
  const sym: GSym = u.sym === 'mix' ? (Math.random() < 0.5 ? 'BTC' : 'ETH') : u.sym;
  const S = prices[sym] ?? GSYMS[sym].demoBase, move = S * sigs[sym] * Math.sqrt(secs);   // one typical move over the window, in dollars
  const step = niceStep(Math.max(move / 2, S * 1e-6));
  const name = GSYMS[sym].name, dur = durLong(secs);
  if (u.kind === 'updown') return { kind: 'updown', sym, secs, lo: null, hi: null, text: `Will ${name} be higher in ${dur}?` };
  if (u.kind === 'strike') {
    const off = (Math.random() < 0.5 ? -1 : 1) * (0.3 + Math.random() * 0.9) * move;
    const K = Math.round((S + off) / step) * step;
    return { kind: 'strike', sym, secs, lo: K, hi: null, text: `Will ${name} be above ${fmtK(K)} in ${dur}?` };
  }
  const half = Math.max(step, Math.round(((0.6 + Math.random() * 0.8) * move) / step) * step), mid = Math.round(S / step) * step;
  return { kind: 'range', sym, secs, lo: mid - half, hi: mid + half, text: `Will ${name} stay between ${fmtK(mid - half)} and ${fmtK(mid + half)} for ${dur}?` };
}

/* ---------- saved progress ---------- */

export interface Call {
  ts: number; sym: GSym; text: string; side: 'yes' | 'no'; price: number; qty: number; pnl: number; result: 'win' | 'loss' | 'push' | 'cashout';
  // added later (older entries do not have them)
  start?: number; secs?: number; final?: number; xp?: number; lesson?: string; run?: number;
}
export const LOG_MAX = 200;
export interface GameState {
  v: 1;
  points: number; xp: number;
  hearts: number; heartsAt: number;          // heartsAt: when the next heart started counting down
  streak: number; lastDay: string | null;   // last day a lesson was finished
  stars: Record<string, number>;            // lesson id -> best stars (1..3)
  calls: number; wins: number; bestCombo: number;
  quest: { day: string; wins: number; xp: number; lessons: number };
  refillDay: string | null;                  // last day the free points refill was used
  log: Call[];                               // newest first, last LOG_MAX
  prefs: Prefs;                              // call length, default contracts, sound (added later: older saves get the defaults)
}
export const GAME_KEY = 'papertrader.game.v1';
const KEY = GAME_KEY;
export const today = () => new Date().toLocaleDateString('en-CA');   // yyyy-mm-dd, local time
const yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return d.toLocaleDateString('en-CA'); };

export const freshGame = (): GameState => ({
  v: 1, points: START_POINTS, xp: 0, hearts: MAX_HEARTS, heartsAt: Date.now(), streak: 0, lastDay: null,
  stars: {}, calls: 0, wins: 0, bestCombo: 0, quest: { day: today(), wins: 0, xp: 0, lessons: 0 }, refillDay: null, log: [], prefs: { ...DEFAULT_PREFS },
});

/** Saved state, with hearts refilled for the time away, a broken streak reset and today's quests started. */
export function loadGame(): GameState {
  let g = freshGame();
  try { const raw = localStorage.getItem(KEY); if (raw) { const s = JSON.parse(raw); if (s?.v === 1) g = { ...g, ...s, prefs: cleanPrefs(s.prefs) }; } } catch { /* start fresh */ }
  return tick(g);
}
export function saveGame(g: GameState) { try { kvSet(KEY, JSON.stringify(g)); } catch { /* ignore */ } }

/** Bring time-based things up to date: hearts, streak, daily quests. */
export function tick(g: GameState, now = Date.now()): GameState {
  let { hearts, heartsAt } = g;
  if (hearts >= MAX_HEARTS) heartsAt = now;
  else { const n = Math.floor((now - heartsAt) / HEART_MS); if (n > 0) { hearts = Math.min(MAX_HEARTS, hearts + n); heartsAt = hearts >= MAX_HEARTS ? now : heartsAt + n * HEART_MS; } }
  const streak = g.lastDay === today() || g.lastDay === yesterday() ? g.streak : 0;
  const quest = g.quest.day === today() ? g.quest : { day: today(), wins: 0, xp: 0, lessons: 0 };
  if (hearts === g.hearts && heartsAt === g.heartsAt && streak === g.streak && quest === g.quest) return g;
  return { ...g, hearts, heartsAt, streak, quest };
}

export const QUESTS = [
  { k: 'wins' as const, label: 'Win 3 calls', goal: 3 },
  { k: 'xp' as const, label: 'Earn 50 XP', goal: 50 },
  { k: 'lessons' as const, label: 'Finish 2 lessons', goal: 2 },
];

/** Unit and lesson unlocked: every earlier lesson must be finished. */
export function unlocked(g: GameState, u: number, l: number) {
  if (u === 0 && l === 0) return true;
  const pu = l === 0 ? u - 1 : u, pl = l === 0 ? LESSONS - 1 : l - 1;
  return (g.stars[lessonId(pu, pl)] ?? 0) > 0;
}
export const starsFor = (wins: number) => (wins >= ROUNDS ? 3 : wins >= ROUNDS - 1 ? 2 : 1);

export function levelOf(xp: number) {
  let lvl = 1, need = 100, left = xp;
  while (left >= need) { left -= need; lvl++; need = Math.round(need * 1.25); }
  return { lvl, into: left, need };
}

/* ---------- the lesson in progress, kept so a reload picks up where you were ---------- */

export interface OpenCall { id: number; side: 'yes' | 'no'; price: number; qty: number; start: number; end: number; q: Question }
export interface Settled { id: number; result: Call['result']; pnl: number; final: number; xp: number; q: Question; side: 'yes' | 'no'; qty: number; price: number; headline: string; at: number }
export interface LessonSnap {
  v: 2; u: number; l: number; run: number;     // run: when this attempt started, to show "this lesson" in the call history
  phase: 'intro' | 'play' | 'done' | 'failed';
  q: Question | null; qty: number;
  open: OpenCall[]; settled: Settled[];
  placed: number;                             // calls bought so far (open + settled)
  results: (boolean | null)[];                // in the order they settled: win, loss, or null for even
  tally: { wins: number; pnl: number; xp: number; combo: number };
  stars: number; focus: number | null; nextId: number;
  tab?: string;   // which browser tab is playing it
}
export const SNAP_KEY = 'papertrader.game.lesson.v1';
/** This tab's id: a lesson is played in one tab at a time. */
export const TAB_ID = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Math.random());

/** Read the saved lesson; an older one-call-at-a-time save is converted, keeping an open call (its points are already paid). */
function readSnap(): LessonSnap | null {
  try {
    const s = JSON.parse(localStorage.getItem(SNAP_KEY) || 'null');
    if (s?.v === 2) return s;
    if (s?.v === 1) {
      const live = s.phase === 'live' && s.pos;
      const done = s.phase === 'done' || s.phase === 'failed';
      return {
        v: 2, u: s.u, l: s.l, run: Date.now(), phase: done ? s.phase : s.phase === 'intro' ? 'intro' : 'play',
        q: s.q ?? null, qty: s.qty ?? 1, open: live ? [{ id: 1, ...s.pos }] : [], settled: [],
        placed: (s.results?.length ?? 0) + (live ? 1 : 0), results: s.results ?? [], tally: s.tally ?? { wins: 0, pnl: 0, xp: 0, combo: 0 },
        stars: s.stars ?? 0, focus: live ? 1 : null, nextId: 2, tab: s.tab,
      };
    }
  } catch { /* nothing saved */ }
  return null;
}
export function loadSnap(u: number, l: number): LessonSnap | null { const s = readSnap(); return s && s.u === u && s.l === l ? s : null; }
export function anySnap(): LessonSnap | null { return readSnap(); }
export function saveSnap(s: LessonSnap) { try { kvSet(SNAP_KEY, JSON.stringify({ ...s, tab: TAB_ID })); } catch { /* ignore */ } }
export function clearSnap() { try { kvRemove(SNAP_KEY); } catch { /* ignore */ } }

/** "u1-2" in the address bar = unit 1, lesson 2. */
export const lessonSlug = (u: number, l: number) => `${UNITS[u].id}-${l + 1}`;
export function parseSlug(s: string | null): { u: number; l: number } | null {
  const m = /^u(\d+)-(\d+)$/.exec(s ?? '');
  if (!m) return null;
  const u = +m[1] - 1, l = +m[2] - 1;
  return u >= 0 && u < UNITS.length && l >= 0 && l < LESSONS ? { u, l } : null;
}
