// Private links for the game. The address bar never says which lesson or step you are on (no "?lesson=u1-1&call=1" to guess or edit):
// it carries a random token, and the token means something only on this device, in this account's database.
//   /trade-practice-gamified?run=Qm3x…   →   { kind: 'lesson', id: 'u1-2', at: 3 }
// A typed or shared link with an unknown token opens the path, so nobody can jump into a locked lesson by editing the URL.
import { kvSet } from './localdb';

export const RUNS_KEY = 'papertrader.game.runs.v1';
export interface RunRec { k: 'lesson' | 'course'; id: string; at: number; ts: number }
type Book = Record<string, RunRec>;

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const TOKEN = /^[0-9A-Za-z]{20}$/;
const MAX_RUNS = 40;

/** 20 characters from the browser's secure random source: about 119 bits, so it cannot be guessed. */
export function newToken(): string {
  const r = new Uint8Array(20); crypto.getRandomValues(r);
  return Array.from(r, v => ALPHABET[v % ALPHABET.length]).join('');
}

function read(): Book { try { const b = JSON.parse(localStorage.getItem(RUNS_KEY) || '{}'); return b && typeof b === 'object' ? b : {}; } catch { return {}; } }
function write(b: Book) { try { kvSet(RUNS_KEY, JSON.stringify(b)); } catch { /* ignore */ } }

/** Start a run and get its token. Old runs beyond the newest 40 are forgotten. */
export function openRun(k: RunRec['k'], id: string, at = 0): string {
  const book = read(), token = newToken();
  book[token] = { k, id, at, ts: Date.now() };
  const keep = Object.entries(book).sort((a, b) => b[1].ts - a[1].ts).slice(0, MAX_RUNS);
  write(Object.fromEntries(keep));
  return token;
}
export function getRun(token: string | null): RunRec | null {
  if (!token || !TOKEN.test(token)) return null;
  const r = read()[token];
  return r && (r.k === 'lesson' || r.k === 'course') && typeof r.id === 'string' ? r : null;
}
export function setRunAt(token: string, at: number) {
  const book = read(), r = book[token];
  if (r && r.at !== at) { book[token] = { ...r, at }; write(book); }
}
export function closeRun(token: string) {
  const book = read();
  if (book[token]) { delete book[token]; write(book); }
}
