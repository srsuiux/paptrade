import type { LogEntry } from './types';

/** Download the trade log as a spreadsheet file. */
export function exportLogCsv(log: LogEntry[]) {
  const q = (x: string) => '"' + x.replace(/"/g, '""') + '"';
  const rows = ['time,type,symbol,action,details', ...log.map(l => [new Date(l.ts).toISOString(), l.cat, l.sym ?? '', q(l.text), q(l.details ?? '')].join(','))];
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([rows.join('\n')], { type: 'text/csv' })); a.download = 'trade-log.csv'; a.click();
}
