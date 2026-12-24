import { kvSet } from '@/lib/localdb';
import type { Alert, Dash, Drawing, ToolId } from './drawings';

const KEY = 'papertrader.draw.v1';

/** Drawings, price alerts and the active drawing tool. Undo / redo, persisted per browser. */
export class DrawStore {
  drawings: Drawing[] = [];
  alerts: Alert[] = [];
  tool: ToolId = 'cursor';
  selected: number | null = null;
  stay = false;            // keep the tool active after each drawing
  magnet = false;          // snap to candle OHLC
  hideAll = false;
  style = { color: '#4da3ff', width: 2, dash: 'solid' as Dash, fill: 0.15 };
  version = 0;
  onAlert: (a: Alert, price: number) => void = () => {};

  private listeners = new Set<() => void>();
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private nextId = 1;
  private prev: Record<string, number> = {};
  private loaded = false;
  private saved: boolean;
  /** saved = false keeps everything in memory, for bar replay. */
  constructor(saved = true) { this.saved = saved; }

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getVersion = () => this.version;
  emit() { this.version++; this.listeners.forEach(l => l()); }

  load() {
    if (this.loaded) return; this.loaded = true;
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (s) { this.drawings = s.drawings ?? []; this.alerts = s.alerts ?? []; this.style = { ...this.style, ...(s.style ?? {}) }; this.nextId = s.nextId ?? 1; }
    } catch { /* ignore */ }
    this.emit();
  }
  /** Another window changed drawings or alerts: take them, without writing them back. Returns the unsubscribe. */
  listenOtherWindows() {
    const on = (e: StorageEvent) => {
      if (e.key !== KEY || !e.newValue) return;
      try {
        const s = JSON.parse(e.newValue);
        this.drawings = s.drawings ?? []; this.alerts = s.alerts ?? []; this.style = { ...this.style, ...(s.style ?? {}) }; this.nextId = Math.max(this.nextId, s.nextId ?? 1);
        this.emit();
      } catch { /* ignore */ }
    };
    window.addEventListener('storage', on); return () => window.removeEventListener('storage', on);
  }
  private persist() {
    if (!this.saved) return;
    try { kvSet(KEY, JSON.stringify({ drawings: this.drawings, alerts: this.alerts, style: this.style, nextId: this.nextId })); } catch { /* ignore */ }
  }
  /** Call BEFORE a user edit so it can be undone. */
  snap() { this.undoStack.push(JSON.stringify(this.drawings)); if (this.undoStack.length > 100) this.undoStack.shift(); this.redoStack = []; }
  /** Call AFTER mutating drawings in place. */
  touch() { this.persist(); this.emit(); }

  newId() { return this.nextId++; }
  get(id: number | null) { return id == null ? undefined : this.drawings.find(d => d.id === id); }
  forSym(sym: string) { return this.drawings.filter(d => d.sym === sym); }

  add(d: Drawing) { this.snap(); this.drawings.push(d); this.selected = d.id; this.touch(); }
  addNoSnap(d: Drawing) { this.drawings.push(d); this.selected = d.id; this.emit(); }
  remove(id: number) { this.snap(); this.drawings = this.drawings.filter(d => d.id !== id); if (this.selected === id) this.selected = null; this.touch(); }
  removeSilent(id: number) { this.drawings = this.drawings.filter(d => d.id !== id); if (this.selected === id) this.selected = null; this.emit(); }
  clearSym(sym: string) { if (!this.forSym(sym).length) return; this.snap(); this.drawings = this.drawings.filter(d => d.sym !== sym); this.selected = null; this.touch(); }
  patch(id: number, p: Partial<Drawing>) { const d = this.get(id); if (!d) return; this.snap(); Object.assign(d, p); this.touch(); }
  clone(id: number) {
    const d = this.get(id); if (!d) return;
    this.snap(); const c: Drawing = JSON.parse(JSON.stringify(d)); c.id = this.newId();
    c.pts = c.pts.map(p => ({ t: p.t + 3 * 60000, p: p.p * 0.998 })); this.drawings.push(c); this.selected = c.id; this.touch();
  }
  toFront(id: number) { const d = this.get(id); if (!d) return; this.snap(); this.drawings = [...this.drawings.filter(x => x.id !== id), d]; this.touch(); }
  select(id: number | null) { if (this.selected !== id) { this.selected = id; this.emit(); } }
  setTool(t: ToolId) { this.tool = t; if (t !== 'cursor') this.selected = null; this.emit(); }
  setStyle(p: Partial<DrawStore['style']>) { this.style = { ...this.style, ...p }; this.persist(); this.emit(); }
  set(p: Partial<Pick<DrawStore, 'stay' | 'magnet' | 'hideAll'>>) { Object.assign(this, p); this.emit(); }

  undo() { const s = this.undoStack.pop(); if (s == null) return; this.redoStack.push(JSON.stringify(this.drawings)); this.drawings = JSON.parse(s); if (!this.get(this.selected)) this.selected = null; this.touch(); }
  redo() { const s = this.redoStack.pop(); if (s == null) return; this.undoStack.push(JSON.stringify(this.drawings)); this.drawings = JSON.parse(s); if (!this.get(this.selected)) this.selected = null; this.touch(); }
  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }

  /* ---- alerts ---- */
  addAlert(sym: string, price: number, current: number) {
    this.alerts.push({ id: this.newId(), sym, price, dir: price >= current ? 'up' : 'down', ts: Date.now() }); this.touch();
  }
  removeAlert(id: number) { this.alerts = this.alerts.filter(a => a.id !== id); this.touch(); }
  checkAlerts(sym: string, price: number) {
    const before = this.prev[sym]; this.prev[sym] = price;
    if (before == null) return;
    for (const a of this.alerts.filter(x => x.sym === sym)) {
      if ((before < a.price && price >= a.price) || (before > a.price && price <= a.price)) {
        this.alerts = this.alerts.filter(x => x.id !== a.id); this.touch(); this.onAlert(a, price);
      }
    }
  }
}
