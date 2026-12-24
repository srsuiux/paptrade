// The analyst's past chats. Saved under `papertrader.*`, so each account keeps its own and it is cleared on sign-out.
import { kvSet } from './localdb';

const KEY = 'papertrader.analyst.chats';
const MAX_CHATS = 20;

export interface Chat<M> { id: number; sym: string; title: string; at: number; msgs: M[] }

/** Newest first. Read from storage each time, so a second tab's chats are not overwritten. */
export function loadChats<M>(): Chat<M>[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
function store<M>(list: Chat<M>[]): Chat<M>[] {
  const kept = list.sort((a, b) => b.at - a.at).slice(0, MAX_CHATS);
  try { kvSet(KEY, JSON.stringify(kept)); } catch { /* storage full */ }
  return kept;
}
export const saveChat = <M>(chat: Chat<M>) => store([chat, ...loadChats<M>().filter(c => c.id !== chat.id)]);
export const dropChat = <M>(id: number) => store(loadChats<M>().filter(c => c.id !== id));
