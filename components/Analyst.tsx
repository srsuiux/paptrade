'use client';
import { useEffect, useRef, useState } from 'react';
import { DISCLAIMER, checklist, fundamentals, latestPrice, parseAsk, previewOf, readMarket, toMarkdown, tradeLevels, type Preview, type Read, type Section, type Topic } from '@/lib/analyst';
import { SYSTEM, buildContext, snapshot, type Snapshot } from '@/lib/aiContext';
import { explain, loadAi, providerOf, streamReply, type AiConfig, type Turn } from '@/lib/llm';
import { AI_CHANGED, openSettings } from './AiSettings';
import { FUT_SYMS } from '@/lib/config';
import { dropChat, loadChats, saveChat, type Chat } from '@/lib/chatHistory';
import Markdown from './Markdown';
import TradePreview from './TradePreview';
import Resizer from './Resizer';
import { upnl } from '@/lib/engine';
import { fmt, sgn, usd } from '@/lib/format';
import type { AccountStore } from '@/lib/store';
import type { Account, Side } from '@/lib/types';

interface Msg { id: number; me?: boolean; text: string; parts?: Section[]; trade?: number; charts?: Preview[]; md?: string; snap?: Snapshot }   // trade: an order this message opened; md: the AI's reply; snap: what it saw
const ASK: Partial<Record<Topic, string>> = {
  full: 'Give me a full analysis.', rsi: 'What is RSI telling us here?', action: 'Read the price action.', swings: 'Where are the swing highs and lows, and what do they mean?',
  levels: 'Which support and resistance levels matter now?', trend: 'What is the trend, on this and the higher timeframe?', indicators: 'What do the indicators say together?',
  plan: 'Long or short right now? Give the call and the win chance.', size: 'How big should a position be if I risk 1%?',
  fundamentals: 'What are the fundamentals and recent news for this market?', performance: 'Review my trading so far and tell me what to fix.',
};
const CHIPS: [string, Topic][] = [['Long or short?', 'plan'], ['Full analysis', 'full'], ['RSI', 'rsi'], ['Price action', 'action'], ['Swings', 'swings'], ['Levels', 'levels'], ['Trend', 'trend'], ['Indicators', 'indicators'], ['Position size', 'size'], ['Fundamentals', 'fundamentals'], ['My performance', 'performance']];

interface Props {
  acct: Account; store: AccountStore;
  sym: string; tf: string;          // the market and timeframe on the chart
  price?: number | null;            // its live price
  blocked?: boolean;                // no live prices: do not fill orders
  onOpenChart: (sym: string) => void;
}

/** The trade analyst: half of the chart screen, about the market on that chart only. */
export default function Analyst({ hidden, ...props }: Props & { hidden?: boolean }) {
  const [open, setOpen] = useState(false);
  const [ai, setAi] = useState<AiConfig | null>(null);
  useEffect(() => {
    const read = () => setAi(loadAi());
    read();
    window.addEventListener(AI_CHANGED, read);
    return () => window.removeEventListener(AI_CHANGED, read);
  }, []);
  return (
    <>
      {open && !hidden && <Panel key={props.sym} ai={ai} onClose={() => setOpen(false)} {...props} />}
      {!open && !hidden && <button className="aifab" aria-label="Open the trade analyst" title="Trade analyst" onClick={() => setOpen(true)}>💬</button>}
    </>
  );
}

function Panel({ acct, store, sym, tf, price, blocked, onOpenChart, ai, onClose }: Props & { ai: AiConfig | null; onClose: () => void }) {
  const [pick, setPick] = useState('');        // '' is automatic, 's' the market, 'o:<id>' the open trade, 'c:<id>' a closed one
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [margin, setMargin] = useState('');
  const [lev, setLev] = useState(5);
  const [chats, setChats] = useState<Chat<Msg>[]>([]);
  const [history_, setHistory] = useState(false);   // the list of past chats is showing
  const [arm, setArm] = useState<number | null>(null);   // the chat whose delete button was pressed once
  const stop = useRef<AbortController | null>(null);
  const [look, setLook] = useState<{ key: string; read: Read } | null>(null);
  const [showLook, setShowLook] = useState(false);
  const chatId = useRef(0), saved = useRef<Msg[]>([]);
  const lock = useRef(false);     // one order or close at a time, however fast the clicks
  const seq = useRef(0), end = useRef<HTMLDivElement>(null), input = useRef<HTMLTextAreaElement>(null);
  const show = (chat: Chat<Msg> | undefined) => {
    chatId.current = chat?.id ?? Date.now(); saved.current = chat?.msgs ?? [];
    seq.current = saved.current.reduce((n, m) => Math.max(n, m.id), 0); setMsgs(saved.current); setArm(null); setHistory(false);
  };
  useEffect(() => {
    const list = loadChats<Msg>().filter(c => c.sym === sym); setChats(list); show(list[0]);
    input.current?.focus();
    return () => stop.current?.abort();   // the chart moved to another market: stop the reply
  }, [sym]);
  // only a chat that has changed is saved, so opening an old one does not move it to the top
  useEffect(() => {
    if (!msgs.length || msgs === saved.current || stop.current) return;
    saved.current = msgs;
    setChats(saveChat({ id: chatId.current, sym, title: msgs.find(m => m.me)?.text.slice(0, 60) ?? 'Chat', at: Date.now(), msgs }).filter(c => c.sym === sym));
  }, [msgs, busy, sym]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [msgs, busy]);

  const held = acct.positions[0];
  const here = held?.sym === sym ? held : undefined;
  const recent = acct.history.filter(t => t.sym === sym).sort((a, b) => b.ts - a.ts).slice(0, 15);
  // until something is chosen: the open trade on this market, otherwise the market itself
  const known = pick === 's' || (pick.startsWith('o:') && `o:${here?.id}` === pick) || recent.some(t => `c:${t.id}` === pick);
  const chosen = known ? pick : here ? `o:${here.id}` : 's';
  const useTf = tf;

  const say = (m: Omit<Msg, 'id'>) => { const id = ++seq.current; setMsgs(x => [...x.slice(-60), { ...m, id }]); return id; };
  const patch = (id: number, m: Partial<Msg>) => setMsgs(x => x.map(v => (v.id === id ? { ...v, ...m } : v)));
  const fill = () => (price != null ? Promise.resolve(price) : latestPrice(sym));
  const suggested = String(Math.max(1, Math.min(50, Math.floor(acct.wallet * 0.1))));

  // the Long / Short pictures follow the chart's timeframe
  const lookKey = `${sym}|${useTf}`;
  useEffect(() => {
    if (held || !showLook) return;
    let alive = true;
    const load = () => readMarket(sym, useTf).then(read => { if (alive) setLook({ key: `${sym}|${useTf}`, read }); }).catch(() => {});
    load(); const t = setInterval(load, 30000);
    return () => { alive = false; clearInterval(t); };
  }, [held, showLook, sym, useTf]);
  // the box grows with what is typed
  useEffect(() => { const el = input.current; if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight + 2, 160)}px`; } }, [text]);

  /** One click: a practice order on this market, with its stop and target already set. */
  const order = async (side: Side) => {
    if (lock.current || busy) return;
    lock.current = true; setBusy(true);
    say({ me: true, text: `${side === 'long' ? 'Long' : 'Short'} ${sym}` });
    try {
      if (blocked) throw new Error('There are no live prices right now, so I will not fill an order.');
      const [r, px] = await Promise.all([readMarket(sym, useTf), fill()]);
      if (store.getSnapshot().positions.length) throw new Error('You already have an open trade. Close it first.');
      const { sl, tp } = tradeLevels(r, side, px, lev), amount = parseFloat(margin || suggested);
      // keep the reason if the account refuses the order
      const toast = store.toast; let why = '';
      store.toast = (m, k) => { why = m; toast(m, k); };
      let id: number | null = null;
      try { id = store.open({ sym, side, price: px, lev, margin: amount, sl, tp }); } finally { store.toast = toast; }
      if (id == null) throw new Error(why || 'The order was not accepted.');
      const checks = checklist(r, side), size = (amount * lev) / px, dec = r.fs.dec;
      say({ text: `Practice order filled · ${sym}`, trade: id, charts: [previewOf(r, side, lev, px)], parts: [
        { title: `${side.toUpperCase()} ${lev}x at ${fmt(px, dec)}`, lines: [`Margin **${usd(amount)}**, position ${usd(amount * lev)}.`], table: [['Level', 'Price', 'Meaning'], ['Stop', fmt(sl, dec), `about ${usd(Math.abs(px - sl) * size)} at risk`], ['Target', fmt(tp, dec), 'twice the risk']] },
        { title: `${checks.filter(c => c.ok).length} of ${checks.length} checks agree with this ${side}`, lines: checks.map(c => `${c.ok ? '✓' : '✕'} ${c.text}`) },
      ] });
      setPick(`o:${id}`);
    } catch (e) {
      say({ text: e instanceof Error && !/fetch|no data|candles|no price/i.test(e.message) ? e.message : `I could not get a price for ${sym}, so nothing was opened.` });
    }
    lock.current = false; setBusy(false);
  };

  const shut = async (id: number) => {
    const p = store.getSnapshot().positions.find(x => x.id === id);
    if (!p || p.sym !== sym || lock.current) return;
    lock.current = true; setBusy(true);
    say({ me: true, text: `Close ${p.sym} ${p.side}` });
    try {
      if (blocked) throw new Error('blocked');
      const px = await fill();
      store.close(id, 'Manual', px);
      const done = store.getSnapshot().history.find(t => t.id === id);
      if (done) { say({ text: `Closed ${done.sym} at ${px}: ${sgn(done.net)} after fees.` }); setPick(`c:${id}`); }
    } catch { say({ text: 'I could not get a live price, so the trade is still open.' }); }
    lock.current = false; setBusy(false);
  };

  /** The conversation so far, as the model sees it: what was asked and what it answered. */
  const history = (): Turn[] => {
    const out: Turn[] = [];
    for (const m of msgs.slice(-12)) {
      const content = m.me ? m.text : m.md ?? (m.parts ? toMarkdown(m.parts) : m.text);
      const role = m.me ? 'user' : 'assistant', last = out[out.length - 1];
      if (last?.role === role) last.content += `\n\n${content}`; else out.push({ role, content });
    }
    while (out[0] && out[0].role !== 'user') out.shift();
    return out;
  };

  /** Send a question to the chosen model, with this market's numbers attached. */
  const ask = async (question: string, target = chosen, at = useTf, topic: Topic = 'full') => {
    setHistory(false);
    if (lock.current || busy) return;
    if (!ai?.key || !ai.model) { setText(question); openSettings(); return; }
    lock.current = true; setBusy(true); setText('');
    const [kind, key] = target.split(':');
    const pos = kind === 'o' ? here : undefined;
    const done = kind === 'c' ? acct.history.find(t => String(t.id) === key) : undefined;
    const past = history();
    // the last time this same thing was analysed, in this chat or an earlier one on this market
    const previous = [...msgs, ...chats.flatMap(c => c.msgs)].flatMap(m => (m.snap && m.snap.target === target && m.snap.tf === at ? [m.snap] : [])).sort((a, b) => b.at - a.at)[0];
    say({ me: true, text: question });
    const controller = new AbortController(), label = `${providerOf(ai.provider).label} · ${ai.model} · ${sym} ${at}`;
    stop.current = controller;
    let reply = 0, got = '', timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => { clearTimeout(timer); timer = undefined; patch(reply, { md: got }); };
    try {
      const news = topic === 'fundamentals' || /news|headline|fundamental|moving|why/i.test(question);
      const [r, headlines] = await Promise.all([
        readMarket(sym, at).catch(() => null),
        news ? fundamentals(sym).then(p => toMarkdown(p.slice(1))).catch(() => '') : '',
      ]);
      const data = r ? buildContext({ read: r, acct, position: pos, closed: done, headlines, previous }) : `No candles for ${sym} could be loaded just now. Say so if the question needs prices.\n\n${headlines}`;
      const charts = r && topic === 'plan' ? (['long', 'short'] as const).map(s => previewOf(r, s, lev)) : undefined;
      reply = say({ text: label, md: '', charts });
      await streamReply(ai, SYSTEM, [...past.filter((_, i) => i < past.length - (past[past.length - 1]?.role === 'user' ? 1 : 0)), { role: 'user', content: `<app_data>\n${data}\n</app_data>\n\n${question}` }],
        controller.signal, delta => { got += delta; timer ??= setTimeout(flush, 80); });
      if (!got) got = '_The model returned no text._';
      else if (r) patch(reply, { snap: snapshot(r, target, pos) });
    } catch (e) {
      got += controller.signal.aborted ? '\n\n_Stopped._' : `${got ? '\n\n' : ''}> ${explain(e)}`;
    }
    if (reply) flush(); else say({ text: label, md: got });
    stop.current = null; lock.current = false; setBusy(false);
  };

  const elsewhere = (other: string) => say({ text: `This chat is about ${sym}. Open the ${other} chart to work on ${other}.` });
  const submit = (typed = text) => {
    const q = typed.trim(); if (!q || busy) return;
    // a few words manage a trade directly: "close my trade", "long", "short"
    const words = parseAsk(q, FUT_SYMS);
    if (/^close( my| the)?( trade| position)?$/i.test(q)) {
      setText(''); setHistory(false);
      if (here) shut(here.id); else if (held) elsewhere(held.sym); else say({ text: 'There is no open trade to close.' });
      return;
    }
    const cmd = /^(?:go )?(long|short)(?: \S+)?$/i.exec(q);
    if (cmd) {
      setText(''); setHistory(false);
      if (words.sym && words.sym !== sym) elsewhere(words.sym); else order(cmd[1].toLowerCase() as Side);
      return;
    }
    const target = /my trade/i.test(q) && here ? `o:${here.id}` : chosen;
    ask(q, target, words.tf ?? useTf, words.topic);
  };

  const openPrice = here && price != null ? price : null;
  const starters = [here ? 'Analyse my trade' : 'What is the trend here?', 'Where would a stop go?', 'What is position size?', `What is moving ${sym}?`];
  // a reply still on its way belongs to the chat that asked, so chats cannot be switched while working
  const newChat = () => { if (busy) return; show(undefined); input.current?.focus(); };
  const remove = (id: number) => {
    if (busy) return;
    if (arm !== id) return setArm(id);
    setChats(dropChat<Msg>(id).filter(c => c.sym === sym)); setArm(null);
    if (id === chatId.current) { show(undefined); setHistory(true); }
  };

  return (
    <>
    <Resizer target="analyst" cssVar="--analyst-w" min={320} max={2400} label="Drag to resize the analyst" />
    {/* keys typed here must not reach the chart's trading shortcuts */}
    <section id="analyst" className="analyst" aria-label="Trade analyst" tabIndex={-1}
      onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') onClose(); }}>
      <header>
        <b>Analyst · {sym} {useTf}</b>
        <span className="anhead">
          <button className="ib" aria-pressed={history_} onClick={() => setHistory(v => !v)}>History</button>
          <button className="ib" disabled={busy} onClick={newChat}>New chat</button>
          <button className="ib" aria-label="Close" onClick={onClose}>✕</button>
        </span>
      </header>
      {(here || recent.length > 0) && <select value={chosen} onChange={e => setPick(e.target.value)} aria-label="What to analyse">
        <option value="s">{sym} chart</option>
        {here && <option value={`o:${here.id}`}>My open {here.side} {here.lev}x</option>}
        {recent.length > 0 && <optgroup label={`Closed ${sym} trades`}>{recent.map(t => <option key={t.id} value={`c:${t.id}`}>{t.side} {sgn(t.net)}</option>)}</optgroup>}
      </select>}
      {history_ ? <nav className="anlog" aria-label="Chat history">
        {!chats.length && <p className="anhint">Your {sym} chats will appear here.</p>}
        {chats.map(c => <div key={c.id} className={'anitem' + (c.id === chatId.current ? ' on' : '')}>
          <button className="antitle" disabled={busy} title={c.title} onClick={() => show(c)}>{c.title}</button>
          <button className="andel" disabled={busy} aria-label={arm === c.id ? `Confirm deleting ${c.title}` : `Delete ${c.title}`} onClick={() => remove(c.id)} onBlur={() => setArm(null)}>{arm === c.id ? 'Delete?' : '✕'}</button>
        </div>)}
      </nav> : (
          <div className="anlog" aria-live="polite">
            {!msgs.length && <div className="anwelcome">
              <h2>What should we look at?</h2>
              <p className="anhint">{ai?.key ? `Ask about ${sym}, or start here:` : 'To chat, set up an AI model: the gear in the chart’s left sidebar. Long, Short and the previews work without it.'}</p>
              {!ai?.key && <button className="anprimary" onClick={openSettings}>Set up AI model</button>}
              <div>{starters.map(q => <button key={q} disabled={busy} onClick={() => submit(q)}>{q}</button>)}</div>
            </div>}
            {msgs.map(m => m.me ? <div key={m.id} className="anme"><Markdown text={m.text} /></div> : (
              <div key={m.id} className="anbot">
                <small>{m.text}</small>
                {m.charts && <div className="anpvs">{m.charts.map(p => <TradePreview key={p.side} p={p} />)}</div>}
                {m.md != null ? (m.md ? <Markdown text={m.md} /> : <p className="anhint">Thinking…</p>) : m.parts && <Markdown text={toMarkdown(m.parts)} />}
                {m.trade != null && acct.positions.some(p => p.id === m.trade) && <div className="anact">
                  <button disabled={busy} onClick={() => shut(m.trade!)}>Close this trade</button>
                  <button disabled={busy} onClick={() => ask('Analyse my trade.', `o:${m.trade}`)}>Analyse it</button>
                </div>}
              </div>
            ))}
            {busy && !stop.current && <p className="anhint">Working…</p>}
            <div ref={end} />
          </div>
      )}
      {here ? (
        <div className="antrade">
          <span className="grow"><b>{here.sym} {here.side.toUpperCase()} {here.lev}x</b>{openPrice != null && <b className={upnl(here, openPrice) >= 0 ? 'up' : 'dn'}> {sgn(upnl(here, openPrice))}</b>}</span>
          <button disabled={busy} onClick={() => { setPick(`o:${here.id}`); ask('Analyse my trade.', `o:${here.id}`); }}>Analyse</button>
          <button disabled={busy} onClick={() => shut(here.id)}>Close</button>
        </div>
      ) : held ? (
        <div className="antrade">
          <span className="grow">Your open trade is on {held.sym}.</span>
          <button onClick={() => onOpenChart(held.sym)}>Open {held.sym} chart</button>
        </div>
      ) : (
        <div className="antrade">
          <label>$<input value={margin} placeholder={suggested} inputMode="decimal" aria-label="Margin in dollars" onChange={e => setMargin(e.target.value)} /></label>
          <label><select value={lev} aria-label="Leverage" onChange={e => setLev(+e.target.value)}>{[1, 2, 5, 10, 25].map(v => <option key={v} value={v}>{v}x</option>)}</select></label>
          <span className="grow" />
          <button className="golong" disabled={busy || blocked} onClick={() => { setHistory(false); order('long'); }}>Long</button>
          <button className="goshort" disabled={busy || blocked} onClick={() => { setHistory(false); order('short'); }}>Short</button>
          <button className="anlook" aria-expanded={showLook} onClick={() => setShowLook(v => !v)}>{showLook ? 'Hide preview' : 'Preview'}</button>
          {showLook && (look?.key === lookKey
            ? <div className="anpvs">{(['long', 'short'] as const).map(s => <TradePreview key={s} p={previewOf(look.read, s, lev)} />)}</div>
            : <small className="anhint">Loading the preview…</small>)}
        </div>
      )}
          <div className="anchips">{CHIPS.map(([label, topic]) => <button key={topic} disabled={busy} onClick={() => ask(ASK[topic] ?? label, chosen, useTf, topic)}>{label}</button>)}</div>
          <form className="ancompose" onSubmit={e => { e.preventDefault(); submit(); }}>
            <textarea ref={input} rows={1} value={text} onChange={e => setText(e.target.value)} placeholder={`Ask about ${sym}`} aria-label="Your question"
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }} />
            {busy && stop.current
              ? <button className="mini" type="button" onClick={() => stop.current?.abort()}>Stop</button>
              : <button className="mini accent" type="submit" disabled={busy}>Send</button>}
          </form>
      <small className="anwarn">Practice money only. AI answers can be wrong. {DISCLAIMER}</small>
    </section>
    </>
  );
}
