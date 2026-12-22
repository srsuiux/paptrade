import { kvSet } from '@/lib/localdb';
// Notes: many pages, each a rich document (stored as HTML). Kept in this browser only.
export interface NoteDoc {
  id: string; title: string; html: string; created: number; updated: number;   // notes are general: not tied to any market
}
const KEY = 'papertrader.notes.v2', OLD = 'papertrader.notes.v1';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function loadNotes(): NoteDoc[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (Array.isArray(v)) return v;
    // carry over the small quick notes from the first version as one page
    const old = JSON.parse(localStorage.getItem(OLD) || '[]');
    if (Array.isArray(old) && old.length) {
      const at = old[0].ts ?? Date.now();
      const html = old.map((n: any) => `<h3>${esc(String(n.sym))} · ${esc(String(n.tag))}</h3>${n.trade ? `<p><em>${esc(String(n.trade))}</em></p>` : ''}${String(n.text).split('\n').map((l: string) => `<p>${esc(l)}</p>`).join('')}`).join('<hr>');
      const doc: NoteDoc = { id: 'imported', title: 'Imported quick notes', html, created: at, updated: at };
      saveNotes([doc]); return [doc];
    }
  } catch { /* ignore */ }
  return [];
}
export function saveNotes(n: NoteDoc[]) { try { kvSet(KEY, JSON.stringify(n)); } catch { /* ignore */ } }

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

const todo = (items: string[]) => `<ul data-type="taskList">${items.map(t => `<li data-type="taskItem" data-checked="false"><p>${t}</p></li>`).join('')}</ul>`;
export const TEMPLATES: { k: string; label: string; title: string; html: string }[] = [
  { k: 'blank', label: 'Blank page', title: '', html: '<p></p>' },
  {
    k: 'plan', label: 'Trade plan', title: 'Trade plan',
    html: `<h2>Setup</h2><p></p><h2>Why now</h2><p></p><h2>Entry · Stop · Target</h2><ul><li><p>Entry: </p></li><li><p>Stop: </p></li><li><p>Target: </p></li></ul><h2>Risk</h2><p>The most I can lose: </p>`
      + `<h2>Checklist</h2>${todo(['Stop loss is set', 'Risk is within my limit', 'Target is worth the risk (R:R 2 or better)', 'I know what makes me exit early', 'I am following the plan, not reacting'])}<h2>I am wrong if</h2><p></p>`,
  },
  {
    k: 'review', label: 'Trade review', title: 'Trade review',
    html: `<h2>What happened</h2><p></p><h2>What went well</h2><p></p><h2>Mistakes</h2><p></p><h2>Lesson</h2><p></p>${todo(['I followed my plan', 'I respected my stop', 'I would take this trade again'])}`,
  },
];
