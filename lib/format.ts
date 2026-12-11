export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const fmt = (n: number | null | undefined, d = 2) =>
  n == null || !isFinite(n) ? '—' : n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
export const usd = (n: number, d = 2) => (n < 0 ? '-' : '') + '$' + fmt(Math.abs(n), d);
export const sgn = (n: number, d = 2) => (n >= 0 ? '+' : '-') + '$' + fmt(Math.abs(n), d);
export const compact = (n: number | null | undefined) =>
  n == null ? '—' : n >= 1e9 ? '$' + (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? '$' + (n / 1e6).toFixed(1) + 'M' : '$' + fmt(n, 0);
export const pad2 = (n: number) => String(n).padStart(2, '0');
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const stamp = (ts: number) => {
  const d = new Date(ts);
  return `${MON[d.getMonth()]} ${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
};
