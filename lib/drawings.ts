export interface Pt { t: number; p: number }          // time (ms) + price: drawings survive timeframe changes
export type Dash = 'solid' | 'dashed' | 'dotted';
export type ToolId = 'cursor' | 'trend' | 'ray' | 'arrow' | 'hline' | 'vline' | 'rect' | 'fib' | 'channel' | 'brush' | 'text' | 'longpos' | 'shortpos' | 'measure' | 'alert';
export type DrawType = Exclude<ToolId, 'cursor' | 'measure' | 'alert'>;

export interface Drawing {
  id: number; type: DrawType; sym: string; pts: Pt[];
  color: string; width: number; dash: Dash; fill: number;
  text?: string; locked?: boolean; hidden?: boolean;
}
export interface Alert { id: number; sym: string; price: number; dir: 'up' | 'down'; ts: number }

export const TOOLS: { id: ToolId; label: string; pts: number; group: number; hint: string }[] = [
  { id: 'cursor',   label: 'Cursor / select',     pts: 0, group: 0, hint: 'Click a drawing to select. Drag it or its handles to edit.' },
  { id: 'trend',    label: 'Trend line',          pts: 2, group: 1, hint: 'Drag, or click two points. Shift = straight. (Alt+T)' },
  { id: 'ray',      label: 'Ray',                 pts: 2, group: 1, hint: 'Line that runs on to the right. Shift = straight.' },
  { id: 'arrow',    label: 'Arrow',               pts: 2, group: 1, hint: 'Drag, or click two points. Shift = straight.' },
  { id: 'hline',    label: 'Horizontal line',     pts: 1, group: 1, hint: 'Click to place at a price. (Alt+H)' },
  { id: 'vline',    label: 'Vertical line',       pts: 1, group: 1, hint: 'Click to place at a time. (Alt+V)' },
  { id: 'channel',  label: 'Parallel channel',    pts: 3, group: 1, hint: 'Drag the base line, then click for the width.' },
  { id: 'fib',      label: 'Fib retracement',     pts: 2, group: 2, hint: 'Drag from swing start to swing end. (Alt+F)' },
  { id: 'rect',     label: 'Rectangle',           pts: 2, group: 2, hint: 'Drag a box. Shift = square.' },
  { id: 'brush',    label: 'Brush',               pts: 0, group: 2, hint: 'Hold and draw freehand.' },
  { id: 'text',     label: 'Text note',           pts: 1, group: 2, hint: 'Click, then type.' },
  { id: 'longpos',  label: 'Long position (R:R)', pts: 1, group: 3, hint: 'Click to drop a long box. Drag the handles for TP / SL.' },
  { id: 'shortpos', label: 'Short position (R:R)', pts: 1, group: 3, hint: 'Click to drop a short box. Drag the handles for TP / SL.' },
  { id: 'measure',  label: 'Measure',             pts: 0, group: 3, hint: 'Drag to measure price, %, bars and time. (Shift+drag also works.)' },
  { id: 'alert',    label: 'Price alert',         pts: 1, group: 3, hint: 'Click a price: you get a toast and a log entry when it is crossed.' },
];
export const toolOf = (id: ToolId) => TOOLS.find(t => t.id === id)!;
export const PALETTE = ['#4da3ff', '#f7931a', '#26a69a', '#ef5350', '#ffffff', '#b388ff', '#f7c948', '#ff6bd6'];
export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618];
const FIB_COL = ['#9aa4b2', '#f23645', '#ff9800', '#4caf50', '#26a69a', '#00bcd4', '#9aa4b2', '#b388ff'];

export interface DCtx {
  g: CanvasRenderingContext2D; W: number; pw: number; hp: number;
  pt: (p: Pt) => { x: number; y: number };
  priceY: (price: number) => number;
  timeX: (t: number) => number;
  fmtP: (v: number) => string;
  barMs: number; up: string; dn: string; lev: number;
  bg: string; ink: string; float: string;
}
export type Hit = { kind: 'handle'; i: number } | { kind: 'body' };

export function newDrawing(type: DrawType, sym: string, pt: Pt, id: number, style: { color: string; width: number; dash: Dash; fill: number }, barMs: number): Drawing {
  const d: Drawing = { id, type, sym, pts: [], ...style };
  if (type === 'longpos' || type === 'shortpos') {
    const long = type === 'longpos', right = pt.t + 24 * barMs;
    d.pts = [pt, { t: right, p: pt.p * (long ? 1.015 : 0.985) }, { t: right, p: pt.p * (long ? 0.995 : 1.005) }];
  } else if (type === 'text') { d.pts = [pt]; d.text = 'Text'; }
  else if (type === 'brush') d.pts = [pt];
  else d.pts = Array.from({ length: toolOf(type).pts }, () => ({ ...pt }));
  if (type === 'channel') d.fill = Math.max(style.fill, 0.08);
  return d;
}

/** White drawings would vanish on a light background, so white means "ink" (the theme's text colour). */
const paint = (color: string, ink: string) => (color.toLowerCase() === '#ffffff' ? ink : color);
function setStyle(d: Drawing, g: CanvasRenderingContext2D, color: string) {
  g.strokeStyle = color; g.fillStyle = color; g.lineWidth = d.width; g.lineCap = 'round'; g.lineJoin = 'round';
  g.setLineDash(d.dash === 'dashed' ? [8, 5] : d.dash === 'dotted' ? [2, 4] : []);
}
function chip(g: CanvasRenderingContext2D, text: string, x: number, y: number, bg: string, align: 'left' | 'center' | 'right' = 'left') {
  g.save(); g.setLineDash([]); g.font = '11px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif'; g.textBaseline = 'middle';
  const w = g.measureText(text).width + 10, x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  g.fillStyle = bg; g.beginPath(); if (g.roundRect) g.roundRect(x0, y - 8, w, 16, 3); else g.rect(x0, y - 8, w, 16); g.fill();
  g.fillStyle = '#fff'; g.textAlign = 'left'; g.fillText(text, x0 + 5, y + 0.5); g.restore();
}
const pct = (a: number, b: number) => ((b - a) / a) * 100;

/** Screen-space handles for a drawing (what the user can drag). */
export function handles(c: DCtx, d: Drawing): { x: number; y: number }[] {
  if (d.type === 'brush') return [];
  if (d.type === 'hline') return [{ x: c.pw / 2, y: c.priceY(d.pts[0].p) }];
  if (d.type === 'vline') return [{ x: c.timeX(d.pts[0].t), y: c.hp / 2 }];
  if (d.type === 'longpos' || d.type === 'shortpos') {
    const x0 = c.timeX(d.pts[0].t), x1 = c.timeX(d.pts[1].t);
    return [{ x: x0, y: c.priceY(d.pts[0].p) }, { x: x1, y: c.priceY(d.pts[1].p) }, { x: x1, y: c.priceY(d.pts[2].p) }];
  }
  return d.pts.map(p => c.pt(p));
}

export function renderDrawing(c: DCtx, d: Drawing, selected: boolean) {
  const g = c.g, color = paint(d.color, c.ink); g.save(); setStyle(d, g, color);
  const P = d.pts.map(p => c.pt(p));
  g.beginPath(); g.rect(0, 0, c.pw, c.hp); g.clip();
  switch (d.type) {
    case 'trend': case 'ray': case 'arrow': {
      const a = P[0], b = P[1]; let x2 = b.x, y2 = b.y;
      if (d.type === 'ray') { const dx = b.x - a.x, dy = b.y - a.y; if (Math.abs(dx) > 0.01) { const k = (c.pw + 80 - a.x) / dx; if (k > 1) { x2 = a.x + dx * k; y2 = a.y + dy * k; } } }
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(x2, y2); g.stroke();
      if (d.type === 'arrow') { const ang = Math.atan2(b.y - a.y, b.x - a.x), L = 10 + d.width * 2; g.setLineDash([]); g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x - L * Math.cos(ang - 0.4), b.y - L * Math.sin(ang - 0.4)); g.lineTo(b.x - L * Math.cos(ang + 0.4), b.y - L * Math.sin(ang + 0.4)); g.closePath(); g.fill(); }
      break;
    }
    case 'hline': {
      const y = c.priceY(d.pts[0].p); g.beginPath(); g.moveTo(0, y); g.lineTo(c.pw, y); g.stroke(); break;
    }
    case 'vline': { const x = c.timeX(d.pts[0].t); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, c.hp); g.stroke(); break; }
    case 'rect': {
      const x = Math.min(P[0].x, P[1].x), y = Math.min(P[0].y, P[1].y), w = Math.abs(P[1].x - P[0].x), h = Math.abs(P[1].y - P[0].y);
      g.globalAlpha = d.fill; g.fillRect(x, y, w, h); g.globalAlpha = 1; g.strokeRect(x, y, w, h); break;
    }
    case 'fib': {
      const x0 = Math.min(P[0].x, P[1].x), p0 = d.pts[0].p, p1 = d.pts[1].p;
      const ys = FIB_LEVELS.map(l => c.priceY(p1 + (p0 - p1) * l));
      for (let i = 0; i < FIB_LEVELS.length - 1; i++) { g.globalAlpha = 0.06; g.fillStyle = FIB_COL[i + 1]; g.fillRect(x0, Math.min(ys[i], ys[i + 1]), c.pw - x0, Math.abs(ys[i + 1] - ys[i])); }
      g.globalAlpha = 1;
      FIB_LEVELS.forEach((l, i) => {
        g.strokeStyle = FIB_COL[i]; g.setLineDash(l === 0 || l === 1 ? [] : [4, 3]); g.beginPath(); g.moveTo(x0, ys[i]); g.lineTo(c.pw, ys[i]); g.stroke();
        g.setLineDash([]); g.fillStyle = FIB_COL[i]; g.font = '11px -apple-system,sans-serif'; g.textBaseline = 'bottom'; g.textAlign = 'left';
        g.fillText(`${l} (${c.fmtP(p1 + (p0 - p1) * l)})`, x0 + 4, ys[i] - 2);
      });
      g.strokeStyle = color; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(P[0].x, P[0].y); g.lineTo(P[1].x, P[1].y); g.stroke();
      break;
    }
    case 'channel': {
      const a = P[0], b = P[1], q = P[2], k = (q.x - a.x) / (b.x - a.x || 1), dy = q.y - (a.y + (b.y - a.y) * k);
      g.globalAlpha = d.fill; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(b.x, b.y + dy); g.lineTo(a.x, a.y + dy); g.closePath(); g.fill(); g.globalAlpha = 1;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.moveTo(a.x, a.y + dy); g.lineTo(b.x, b.y + dy); g.stroke();
      g.setLineDash([4, 4]); g.globalAlpha = 0.6; g.beginPath(); g.moveTo(a.x, a.y + dy / 2); g.lineTo(b.x, b.y + dy / 2); g.stroke();
      break;
    }
    case 'brush': { g.beginPath(); P.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke(); break; }
    case 'text': {
      g.setLineDash([]); g.font = `${11 + d.width * 1.5}px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif`; g.textBaseline = 'middle';
      const tx = d.text || 'Text', w = g.measureText(tx).width + 12, h = 16 + d.width * 2;
      g.fillStyle = c.float; g.fillRect(P[0].x, P[0].y - h / 2, w, h); g.strokeRect(P[0].x + 0.5, P[0].y - h / 2 + 0.5, w, h);
      g.fillStyle = color; g.textAlign = 'left'; g.fillText(tx, P[0].x + 6, P[0].y + 0.5); break;
    }
    case 'longpos': case 'shortpos': {
      const x0 = c.timeX(d.pts[0].t), x1 = c.timeX(d.pts[1].t), yE = c.priceY(d.pts[0].p), yT = c.priceY(d.pts[1].p), yS = c.priceY(d.pts[2].p);
      const entry = d.pts[0].p, tp = d.pts[1].p, sl = d.pts[2].p, long = d.type === 'longpos', w = x1 - x0;
      g.setLineDash([]);
      g.fillStyle = 'rgba(38,166,154,.2)'; g.fillRect(x0, Math.min(yE, yT), w, Math.abs(yT - yE));
      g.fillStyle = 'rgba(239,83,80,.2)'; g.fillRect(x0, Math.min(yE, yS), w, Math.abs(yS - yE));
      g.strokeStyle = c.up; g.lineWidth = 1.2; g.strokeRect(x0, Math.min(yE, yT), w, Math.abs(yT - yE));
      g.strokeStyle = c.dn; g.strokeRect(x0, Math.min(yE, yS), w, Math.abs(yS - yE));
      g.strokeStyle = c.ink; g.setLineDash([5, 3]); g.beginPath(); g.moveTo(x0, yE); g.lineTo(x1, yE); g.stroke(); g.setLineDash([]);
      const reward = Math.abs(tp - entry), risk = Math.abs(entry - sl), rr = risk ? reward / risk : 0, dirv = long ? 1 : -1;
      const roe = (v: number) => ((v - entry) / entry) * 100 * c.lev * dirv;
      const mid = (x0 + x1) / 2;
      chip(g, `Target ${c.fmtP(tp)} · ${pct(entry, tp) >= 0 ? '+' : ''}${pct(entry, tp).toFixed(2)}% · ${roe(tp) >= 0 ? '+' : ''}${roe(tp).toFixed(0)}% ROE @${c.lev}x`, mid, (yT + yE) / 2, 'rgba(29,107,99,.95)', 'center');
      chip(g, `Stop ${c.fmtP(sl)} · ${pct(entry, sl) >= 0 ? '+' : ''}${pct(entry, sl).toFixed(2)}% · ${roe(sl) >= 0 ? '+' : ''}${roe(sl).toFixed(0)}% ROE @${c.lev}x`, mid, (yS + yE) / 2, 'rgba(122,43,42,.95)', 'center');
      chip(g, `${long ? 'LONG' : 'SHORT'} · Entry ${c.fmtP(entry)} · R:R ${rr.toFixed(2)}`, mid, yE - (long ? -12 : -12), 'rgba(42,51,66,.97)', 'center');
      break;
    }
  }
  g.restore();
  if (d.type === 'hline') {   // price tag on the axis
    const y = c.priceY(d.pts[0].p); g.save(); g.fillStyle = color; g.beginPath(); g.roundRect?.(c.pw + 1, y - 9, c.W - c.pw - 2, 18, 2); g.fill();
    g.fillStyle = color === d.color ? '#000' : c.bg; g.font = '11.5px -apple-system,sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(c.fmtP(d.pts[0].p), c.pw + 6, y + 0.5); g.restore();
  }
  if (selected) {
    g.save(); g.setLineDash([]);
    for (const h of handles(c, d)) {
      if (h.x < -10 || h.x > c.pw + 10 || h.y < -10 || h.y > c.hp + 10) continue;
      g.fillStyle = c.bg; g.strokeStyle = d.type.endsWith('pos') ? c.ink : color; g.lineWidth = 2; g.beginPath(); g.arc(h.x, h.y, 5, 0, 7); g.fill(); g.stroke();
    }
    g.restore();
  }
}

function distSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function hitDrawing(c: DCtx, d: Drawing, x: number, y: number, selected: boolean): Hit | null {
  if (selected) {
    const hs = handles(c, d);
    for (let i = 0; i < hs.length; i++) if (Math.hypot(hs[i].x - x, hs[i].y - y) <= 9) return { kind: 'handle', i };
  }
  const P = d.pts.map(p => c.pt(p)), T = 6;
  switch (d.type) {
    case 'trend': case 'ray': case 'arrow': {
      const a = P[0], b = P[1]; let x2 = b.x, y2 = b.y;
      if (d.type === 'ray') { const dx = b.x - a.x, dy = b.y - a.y; if (Math.abs(dx) > 0.01) { const k = (c.pw + 80 - a.x) / dx; if (k > 1) { x2 = a.x + dx * k; y2 = a.y + dy * k; } } }
      return distSeg(x, y, a.x, a.y, x2, y2) <= T ? { kind: 'body' } : null;
    }
    case 'hline': return Math.abs(y - c.priceY(d.pts[0].p)) <= T ? { kind: 'body' } : null;
    case 'vline': return Math.abs(x - c.timeX(d.pts[0].t)) <= T ? { kind: 'body' } : null;
    case 'rect': {
      const x0 = Math.min(P[0].x, P[1].x), x1 = Math.max(P[0].x, P[1].x), y0 = Math.min(P[0].y, P[1].y), y1 = Math.max(P[0].y, P[1].y);
      const inside = x >= x0 && x <= x1 && y >= y0 && y <= y1;
      const edge = inside && (x - x0 < T || x1 - x < T || y - y0 < T || y1 - y < T);
      return edge || (inside && d.fill > 0.02) ? { kind: 'body' } : null;
    }
    case 'fib': {
      const x0 = Math.min(P[0].x, P[1].x), p0 = d.pts[0].p, p1 = d.pts[1].p;
      if (x < x0 - T || x > c.pw) return null;
      return FIB_LEVELS.some(l => Math.abs(y - c.priceY(p1 + (p0 - p1) * l)) <= T) ? { kind: 'body' } : null;
    }
    case 'channel': {
      const a = P[0], b = P[1], q = P[2], k = (q.x - a.x) / (b.x - a.x || 1), dy = q.y - (a.y + (b.y - a.y) * k);
      return distSeg(x, y, a.x, a.y, b.x, b.y) <= T || distSeg(x, y, a.x, a.y + dy, b.x, b.y + dy) <= T ? { kind: 'body' } : null;
    }
    case 'brush': { for (let i = 1; i < P.length; i++) if (distSeg(x, y, P[i - 1].x, P[i - 1].y, P[i].x, P[i].y) <= T) return { kind: 'body' }; return null; }
    case 'text': {
      const w = (d.text?.length ?? 4) * (6 + d.width * 0.8) + 14, h = 18 + d.width * 2;
      return x >= P[0].x && x <= P[0].x + w && Math.abs(y - P[0].y) <= h / 2 ? { kind: 'body' } : null;
    }
    case 'longpos': case 'shortpos': {
      const x0 = c.timeX(d.pts[0].t), x1 = c.timeX(d.pts[1].t), ya = c.priceY(d.pts[1].p), yb = c.priceY(d.pts[2].p);
      return x >= Math.min(x0, x1) && x <= Math.max(x0, x1) && y >= Math.min(ya, yb) && y <= Math.max(ya, yb) ? { kind: 'body' } : null;
    }
  }
  return null;
}

/** Move one handle. Handles the special shapes (position boxes keep TP/SL on the same time column). */
export function moveHandle(d: Drawing, i: number, pt: Pt) {
  if (d.type === 'hline') { d.pts[0] = { t: d.pts[0].t, p: pt.p }; return; }
  if (d.type === 'vline') { d.pts[0] = { t: pt.t, p: d.pts[0].p }; return; }
  if (d.type === 'longpos' || d.type === 'shortpos') {
    if (i === 0) { const dt = pt.t - d.pts[0].t, dp = pt.p - d.pts[0].p; d.pts = d.pts.map(q => ({ t: q.t + dt, p: q.p + dp })); return; }
    d.pts[i] = { t: Math.max(pt.t, d.pts[0].t + 1), p: pt.p };
    const t = d.pts[i].t; d.pts[1] = { ...d.pts[1], t }; d.pts[2] = { ...d.pts[2], t };
    return;
  }
  d.pts[i] = pt;
}
export function translate(d: Drawing, orig: Pt[], dt: number, dp: number) {
  d.pts = orig.map(q => ({ t: d.type === 'hline' ? q.t : q.t + dt, p: d.type === 'vline' ? q.p : q.p + dp }));
}
