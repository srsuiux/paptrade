'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TaskList } from '@tiptap/extension-task-list';
import { TaskItem } from '@tiptap/extension-task-item';
import { Placeholder } from '@tiptap/extension-placeholder';
import { Highlight } from '@tiptap/extension-highlight';
import { usePersisted } from '@/lib/persist';
import { loadNotes, newId, saveNotes, TEMPLATES, type NoteDoc } from '@/lib/notes';

const stamp = (t: number) => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const plain = (html: string) => html.replace(/<\/(p|h\d|li|blockquote|pre)>/g, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

type Cmd = { k: string; label: string; hint: string; run: (e: Editor) => void };
const CMDS: Cmd[] = [
  { k: 'text', label: 'Text', hint: 'Plain paragraph', run: e => e.chain().focus().setParagraph().run() },
  { k: 'h1', label: 'Heading 1', hint: 'Big section title', run: e => e.chain().focus().setHeading({ level: 1 }).run() },
  { k: 'h2', label: 'Heading 2', hint: 'Section title', run: e => e.chain().focus().setHeading({ level: 2 }).run() },
  { k: 'h3', label: 'Heading 3', hint: 'Small title', run: e => e.chain().focus().setHeading({ level: 3 }).run() },
  { k: 'todo', label: 'To-do list', hint: 'Checkboxes', run: e => e.chain().focus().toggleTaskList().run() },
  { k: 'bullet', label: 'Bulleted list', hint: 'Simple list', run: e => e.chain().focus().toggleBulletList().run() },
  { k: 'number', label: 'Numbered list', hint: 'Steps in order', run: e => e.chain().focus().toggleOrderedList().run() },
  { k: 'quote', label: 'Quote', hint: 'Call something out', run: e => e.chain().focus().toggleBlockquote().run() },
  { k: 'divider', label: 'Divider', hint: 'A line between parts', run: e => e.chain().focus().setHorizontalRule().run() },
  { k: 'code', label: 'Code block', hint: 'Fixed-width text', run: e => e.chain().focus().toggleCodeBlock().run() },
];

/** One note page: title + a block editor (type "/" for blocks, "[] " for a to-do, "# " for a heading). */
function NoteEditor({ note, onHtml }: { note: NoteDoc; onHtml: (html: string) => void }) {
  const [slash, setSlash] = useState<{ from: number; to: number; q: string; x: number; y: number } | null>(null);
  const [idx, setIdx] = useState(0);
  const st = useRef({ slash: null as typeof slash, items: [] as Cmd[], idx: 0, editor: null as Editor | null });
  const items = useMemo(() => (slash ? CMDS.filter(c => (c.label + c.k).toLowerCase().includes(slash.q.toLowerCase())) : []), [slash]);
  st.current.slash = slash; st.current.items = items; st.current.idx = idx;

  const pick = (c: Cmd) => {
    const { editor, slash: sl } = st.current; if (!editor || !sl) return;
    editor.chain().focus().deleteRange({ from: sl.from, to: sl.to }).run(); c.run(editor); setSlash(null);
  };
  const look = (e: Editor) => {
    const { $from, empty } = e.state.selection;
    if (!empty || !$from.parent.isTextblock || $from.parent.type.name === 'codeBlock') return setSlash(null);
    const m = /^\/([\w ]{0,14})$/.exec($from.parent.textBetween(0, $from.parentOffset, undefined, '\0'));
    if (!m) return setSlash(null);
    const c = e.view.coordsAtPos($from.pos);
    setSlash(prev => { if (!prev || prev.q !== m[1]) setIdx(0); return { from: $from.start(), to: $from.pos, q: m[1], x: c.left, y: c.bottom + 6 }; });
  };

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
      TaskList, TaskItem.configure({ nested: true }), Highlight,
      Placeholder.configure({ placeholder: "Write, or type '/' for blocks…" }),
    ],
    content: note.html,
    editorProps: {
      attributes: { class: 'nbody', spellcheck: 'true' },
      handleKeyDown: (_v, ev) => {
        const s = st.current; if (!s.slash || !s.items.length) return false;
        if (ev.key === 'ArrowDown') { setIdx(i => (i + 1) % s.items.length); return true; }
        if (ev.key === 'ArrowUp') { setIdx(i => (i - 1 + s.items.length) % s.items.length); return true; }
        if (ev.key === 'Enter') { pick(s.items[Math.min(s.idx, s.items.length - 1)]); return true; }
        if (ev.key === 'Escape') { setSlash(null); return true; }
        return false;
      },
    },
    onUpdate: ({ editor: e }) => { onHtml(e.getHTML()); look(e); },
    onSelectionUpdate: ({ editor: e }) => look(e),
  });
  st.current.editor = editor;

  const B = ({ on, act, label, title }: { on?: boolean; act: () => void; label: string; title: string }) =>
    <button className={'tb' + (on ? ' on' : '')} title={title} aria-label={title} onMouseDown={e => e.preventDefault()} onClick={act}>{label}</button>;
  const c = () => editor!.chain().focus();

  return (
    <div className="nedwrap">
      {editor && <div className="ntoolbar" role="toolbar" aria-label="Format">
        <B title="Bold" label="B" on={editor.isActive('bold')} act={() => c().toggleBold().run()} />
        <B title="Italic" label="I" on={editor.isActive('italic')} act={() => c().toggleItalic().run()} />
        <B title="Strikethrough" label="S" on={editor.isActive('strike')} act={() => c().toggleStrike().run()} />
        <B title="Highlight" label="▇" on={editor.isActive('highlight')} act={() => c().toggleHighlight().run()} />
        <i className="tsep" />
        <B title="Heading 1" label="H1" on={editor.isActive('heading', { level: 1 })} act={() => c().toggleHeading({ level: 1 }).run()} />
        <B title="Heading 2" label="H2" on={editor.isActive('heading', { level: 2 })} act={() => c().toggleHeading({ level: 2 }).run()} />
        <B title="To-do list" label="☑" on={editor.isActive('taskList')} act={() => c().toggleTaskList().run()} />
        <B title="Bulleted list" label="•" on={editor.isActive('bulletList')} act={() => c().toggleBulletList().run()} />
        <B title="Numbered list" label="1." on={editor.isActive('orderedList')} act={() => c().toggleOrderedList().run()} />
        <B title="Quote" label="❝" on={editor.isActive('blockquote')} act={() => c().toggleBlockquote().run()} />
        <B title="Divider" label="—" act={() => c().setHorizontalRule().run()} />
      </div>}
      <div className="nscroll"><EditorContent editor={editor} /></div>
      {slash && items.length > 0 && <div className="slashmenu" style={{ left: Math.min(slash.x, window.innerWidth - 260), top: Math.min(slash.y, window.innerHeight - 320) }} role="listbox">
        {items.map((m, i) => <button key={m.k} role="option" aria-selected={i === idx} className={i === idx ? 'on' : ''} onMouseDown={e => e.preventDefault()} onMouseEnter={() => setIdx(i)} onClick={() => pick(m)}><b>{m.label}</b><small>{m.hint}</small></button>)}
      </div>}
    </div>
  );
}

export default function NotesPane({ onClose }: { onClose: () => void }) {
  const [notes, setNotes] = useState<NoteDoc[]>([]);
  const [ready, setReady] = useState(false);
  const [active, setActive, activeReady] = usePersisted<string | null>('notes.active', null);
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState(false);
  const [showList, setShowList] = usePersisted('notes.list', true);
  const [undo, setUndo] = useState<{ note: NoteDoc; at: number } | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef<NoteDoc[]>([]);
  const hydrated = useRef(false);

  useEffect(() => { setNotes(loadNotes()); setReady(true); }, []);
  // once both the notes and the remembered choice are loaded, fall back to the latest note if the remembered one is gone
  useEffect(() => { if (ready && activeReady && !notes.some(n => n.id === active)) setActive(notes.length ? [...notes].sort((a, b) => b.updated - a.updated)[0].id : null); }, [ready, activeReady]); // eslint-disable-line react-hooks/exhaustive-deps
  // another window saved the notes: take them (unless identical), so two windows share one notebook
  useEffect(() => {
    const on = (e: StorageEvent) => {
      if (e.key !== 'papertrader.notes.v2' || !e.newValue) return;
      try { const v = JSON.parse(e.newValue); if (Array.isArray(v) && JSON.stringify(v) !== JSON.stringify(latest.current)) setNotes(v); } catch { /* ignore */ }
    };
    window.addEventListener('storage', on); return () => window.removeEventListener('storage', on);
  }, []);
  latest.current = notes; if (ready) hydrated.current = true;   // only after the saved notes are in state, so an early unmount never writes an empty list
  useEffect(() => { if (!ready) return; const t = setTimeout(() => saveNotes(notes), 350); return () => clearTimeout(t); }, [notes, ready]);
  useEffect(() => () => { if (hydrated.current) saveNotes(latest.current); }, []);

  const create = (k: string) => {
    const t = TEMPLATES.find(x => x.k === k) ?? TEMPLATES[0], now = Date.now();
    const n: NoteDoc = { id: newId(), title: t.title, html: t.html, created: now, updated: now };
    setNotes(a => [n, ...a]); setActive(n.id); setMenu(false); setQ('');
  };
  const patch = (id: string, p: Partial<NoteDoc>) => setNotes(a => a.map(n => (n.id === id ? { ...n, ...p, updated: Date.now() } : n)));
  const remove = (id: string) => {
    const n = notes.find(x => x.id === id); if (!n) return;
    const rest = notes.filter(x => x.id !== id); setNotes(rest);
    if (active === id) setActive(rest.length ? [...rest].sort((a, b) => b.updated - a.updated)[0].id : null);
    clearTimeout(undoTimer.current); setUndo({ note: n, at: Date.now() }); undoTimer.current = setTimeout(() => setUndo(null), 7000);
  };
  const restore = () => { if (!undo) return; setNotes(a => [undo.note, ...a]); setActive(undo.note.id); setUndo(null); clearTimeout(undoTimer.current); };

  const list = useMemo(() => {
    const k = q.trim().toLowerCase();
    return [...notes].sort((a, b) => b.updated - a.updated)
      .filter(n => (!k || (n.title + ' ' + plain(n.html)).toLowerCase().includes(k)));
  }, [notes, q]);
  const note = notes.find(n => n.id === active) ?? null;

  return (
    <section id="notes" aria-label="Notes">
      <header className="nhead">
        <button className="ghost" title={showList ? 'Hide the list' : 'Show the list'} onClick={() => setShowList(v => !v)}>☰</button>
        <b>Notes</b><span className="grow2" />
        <div className="nnew">
          <button className="mini accent" onClick={() => setMenu(v => !v)} aria-haspopup="menu" aria-expanded={menu}>＋ New note</button>
          {menu && <div className="nmenu" role="menu">{TEMPLATES.map(t => <button key={t.k} role="menuitem" onClick={() => create(t.k)}>{t.label}</button>)}</div>}
        </div>
        <button className="ghost" title="Close notes" aria-label="Close notes" onClick={onClose}>✕</button>
      </header>
      <div className="nbodywrap">
        {showList && <aside className="nlistcol">
          <input className="nsearch" value={q} onChange={e => setQ(e.target.value)} placeholder="Search notes" aria-label="Search notes" />
          <div className="nrows">
            {list.map(n => (
              <div key={n.id} className={'nrow' + (n.id === active ? ' on' : '')} onClick={() => setActive(n.id)} role="button" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter') setActive(n.id); }}>
                <b>{n.title.trim() || 'Untitled'}</b>
                <span className="nsnip">{plain(n.html).slice(0, 70) || 'Empty note'}</span>
                <small>{stamp(n.updated)}</small>
                <button className="nx" title="Delete note" aria-label="Delete note" onClick={e => { e.stopPropagation(); remove(n.id); }}>🗑</button>
              </div>
            ))}
            {ready && !list.length && <div className="nempty">{notes.length ? 'No notes match.' : 'No notes yet.'}</div>}
          </div>
        </aside>}
        <div className="nmain">
          {note ? <>
            <div className="nmeta">
              <input className="ntitle" value={note.title} onChange={e => patch(note.id, { title: e.target.value })} placeholder="Untitled" aria-label="Note title" />
              <div className="nchips"><small>Edited {stamp(note.updated)}</small><button className="mini dnbtn" onClick={() => remove(note.id)}>Delete</button></div>
            </div>
            <NoteEditor key={note.id} note={note} onHtml={html => patch(note.id, { html })} />
          </> : <div className="nblank"><p>{ready ? 'Pick a note, or start a new one.' : ''}</p><button className="mini accent" onClick={() => create('plan')}>＋ New trade plan</button><button className="mini" onClick={() => create('blank')}>＋ Blank page</button></div>}
        </div>
      </div>
      {undo && <div className="nundo" role="status">Note deleted <button className="mini accent" onClick={restore}>Undo</button></div>}
    </section>
  );
}
