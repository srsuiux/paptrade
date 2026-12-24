import type { ReactNode } from 'react';

// A small Markdown renderer for the analyst's chat: headings, bold, italic, code, links, lists, quotes,
// tables and rules. It builds React elements and never inserts HTML, so text cannot run as markup.

const INLINE = /(`[^`]+`|\*\*[^*]+\*\*|~~[^~]+~~|\*[^*\s][^*]*\*|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g;

function inline(text: string): ReactNode[] {
  return text.split(INLINE).map((t, i) => {
    if (i % 2 === 0) return t;
    if (t[0] === '`') return <code key={i}>{t.slice(1, -1)}</code>;
    if (t.startsWith('**')) return <strong key={i}>{inline(t.slice(2, -2))}</strong>;
    if (t.startsWith('~~')) return <del key={i}>{t.slice(2, -2)}</del>;
    if (t[0] === '*') return <em key={i}>{inline(t.slice(1, -1))}</em>;
    const at = t.lastIndexOf('](');
    return <a key={i} href={t.slice(at + 2, -1)} target="_blank" rel="noopener noreferrer">{t.slice(1, at)}</a>;
  });
}

const BLOCK = /^(```|#{1,6}\s|>\s?|\s*[-*+]\s|\s*\d+\.\s|\||---+\s*$)/;
const cells = (row: string) => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));

export default function Markdown({ text }: { text: string }) {
  const lines = text.split('\n'), out: ReactNode[] = [];
  let i = 0;
  const take = (re: RegExp) => { const got: string[] = []; while (i < lines.length && re.test(lines[i])) got.push(lines[i++].replace(re, '')); return got; };
  while (i < lines.length) {
    const line = lines[i], key = out.length;
    if (!line.trim()) { i++; continue; }
    if (line.startsWith('```')) {
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i].startsWith('```'); i++) code.push(lines[i]);
      i++; out.push(<pre key={key}><code>{code.join('\n')}</code></pre>);
    } else if (/^#{1,6}\s/.test(line)) {
      const level = line.indexOf(' '), H = level <= 2 ? 'h3' : 'h4';
      out.push(<H key={key}>{inline(line.slice(level + 1))}</H>); i++;
    } else if (/^---+\s*$/.test(line)) { out.push(<hr key={key} />); i++; }
    else if (/^>\s?/.test(line)) out.push(<blockquote key={key}>{inline(take(/^>\s?/).join(' '))}</blockquote>);
    else if (/^\s*[-*+]\s/.test(line)) out.push(<ul key={key}>{take(/^\s*[-*+]\s/).map((t, n) => <li key={n}>{inline(t)}</li>)}</ul>);
    else if (/^\s*\d+\.\s/.test(line)) out.push(<ol key={key}>{take(/^\s*\d+\.\s/).map((t, n) => <li key={n}>{inline(t)}</li>)}</ol>);
    else if (line.startsWith('|') && /^\|[\s:|-]+\|?$/.test(lines[i + 1] ?? '')) {
      const head = cells(line), rows: string[][] = [];
      for (i += 2; i < lines.length && lines[i].startsWith('|'); i++) rows.push(cells(lines[i]));
      out.push(<div key={key} className="mdtable"><table><thead><tr>{head.map((c, n) => <th key={n}>{inline(c)}</th>)}</tr></thead>
        <tbody>{rows.map((r, m) => <tr key={m}>{r.map((c, n) => <td key={n}>{inline(c)}</td>)}</tr>)}</tbody></table></div>);
    } else {
      const para = [lines[i++]];
      while (i < lines.length && lines[i].trim() && !BLOCK.test(lines[i])) para.push(lines[i++]);
      out.push(<p key={key}>{para.map((t, n) => <span key={n}>{n > 0 && <br />}{inline(t)}</span>)}</p>);
    }
  }
  return <div className="md">{out}</div>;
}
