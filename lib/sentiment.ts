// Rough headline sentiment: which way would this story usually push crypto, and how much does it count?
// Word matching on the headline only. It is not a price forecast.
//
//   tone   = +1 (up), −1 (down) or 0 (neutral / unclear)
//   weight = category weight × 1.5 if high impact × 0.5^(age / 90 minutes)
//   up %   = weight of the up stories ÷ weight of all stories in the window (same for down and neutral)
import type { Category, NewsItem } from './news';

export const WINDOWS = [3, 6, 12] as const;
export const HALF_LIFE_MIN = 90;
export const WEIGHT: Record<Category, number> = { 'Macro': 3, 'Regulation': 2.5, 'ETF & big money': 2.5, 'Hacks': 2, 'Exchanges & stablecoins': 2, 'Big moves': 1.5, 'Geopolitics': 1.5 };
const LEAN = 15;   // points between up % and down % before the total is called one way

export type Tone = 1 | -1 | 0;

// phrases whose meaning is clear on their own, counted double
const UP = [/\brate cuts?\b|\bcuts? (interest )?rates?\b/, /\b(inflation|cpi|ppi) (eas\w+|cool\w*|slow\w*|fall\w*|declin\w*|edg\w+ down)\b/, /\bshort liquidations?\b/, /\b(ceasefire|peace deal|trade deal)\b/,
  /\binflows?\b/, /\bdovish\b/, /\bbuyers return\b|\btax breaks?\b/, /\b(approv\w+|adopt\w+|greenlight\w*|all-time high|record high)\b/, /\b(etf|case|lawsuit|charges?) (approv\w+|dismiss\w+|dropped)\b/];
const DOWN = [/\bhawkish\b/, /\bfed(eral reserve)? (hikes|raises|increases)\b/, /\b(loses|losing|losses|weighs? on)\b/, /\brate hikes?\b|\b(hikes?|raises?|raising|raised) (key )?(interest )?rates?\b/, /\b(sticky|hot|high|stubborn) (us )?inflation\b|\binflation (remains|stays) high\b/, /\blong liquidations?\b/, /\boutflows?\b/,
  /\b(hack\w*|exploit\w*|stolen|drain\w*|theft|heist|breach\w*|rug ?pull)\b/, /\b(bans?|banned|sues?|sued|lawsuit|charges?|indict\w*|crackdown)\b/, /\b(bankrupt\w*|insolven\w*|depeg\w*|delist\w*|halts?|halted|frozen)\b/,
  /\b(bear market|sell-?off|record low)\b/];
// plain direction words; for the subjects below, "up" is bad for crypto and "down" is good
const RISE = /\b(surg\w+|soar\w*|rall(y|ies|ied)|jump\w*|climb\w*|gain\w*|ris(e|es|ing)|rose|rebound\w*|recover\w*|boost\w*|spik\w+|bull(ish)?)\b/g;
const FALL = /\b(fall\w*|fell|plunge\w*|plummet\w*|crash\w*|tumbl\w+|slid\w*|slip\w*|drop\w*|sink\w*|sank|tank\w*|declin\w+|slump\w*|eas(e|es|ed|ing)|bear(ish)?|fears?|angst|worr\w+|warn\w*)\b/g;
const INVERSE = /^\W*(?:\w+\W+){0,2}?(oil|crude|inflation|cpi|ppi|yields?|dollar|unemployment|jobless|tariffs?)\b|\b(oil prices?|crude|bond yields?|treasury yields?|the dollar)\b/;

export function toneOf(title: string): Tone {
  const t = title.toLowerCase(), flip = INVERSE.test(t) ? -1 : 1;
  const count = (list: RegExp[]) => list.filter(re => re.test(t)).length;
  const score = 2 * (count(UP) - count(DOWN)) + flip * ((t.match(RISE)?.length ?? 0) - (t.match(FALL)?.length ?? 0));
  return Math.sign(score) as Tone;
}

export const weightOf = (n: NewsItem, now: number) => WEIGHT[n.category] * (n.high ? 1.5 : 1) * 0.5 ** (Math.max(0, now - n.ts) / (HALF_LIFE_MIN * 60000));

export interface Sentiment {
  up: number; down: number; flat: number; count: number; lean: 'up' | 'down' | 'mixed';
  share: Map<string, number>;   // each story's share of the total weight, in %, by link
}

export function sentiment(items: NewsItem[], now: number, hours: number = WINDOWS[0]): Sentiment {
  const recent = items.filter(n => now - n.ts <= hours * 3600e3);
  const total = recent.reduce((s, n) => s + weightOf(n, now), 0), share = new Map<string, number>();
  let up = 0, down = 0;
  for (const n of recent) {
    const pc = (weightOf(n, now) / total) * 100, tone = toneOf(n.title);
    share.set(n.link, pc);
    if (tone > 0) up += pc; else if (tone < 0) down += pc;
  }
  up = Math.round(up); down = Math.round(down);
  return { up, down, flat: recent.length ? Math.max(0, 100 - up - down) : 0, count: recent.length, lean: up - down >= LEAN ? 'up' : down - up >= LEAN ? 'down' : 'mixed', share };
}
