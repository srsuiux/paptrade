import { load, locked, quoteSince, save, settleAll } from '@/lib/jcServer';
import { Refused, close, jcMarket, open, priceKey, setLevel, setTpPct, type JcWallet } from '@/lib/jcWallet';

export const dynamic = 'force-dynamic';

const fail = (e: unknown) => {
  if (e instanceof Refused) return Response.json({ error: e.message }, { status: 400 });
  console.error(e);
  return Response.json({ error: 'The wallet could not be read or saved. It works on your own computer only.' }, { status: 500 });
};

/** The wallet, after anything its stops, targets or liquidation prices have done. */
export async function GET() {
  try {
    return await locked(async () => {
      const before = await load(), { wallet, prices } = await settleAll(before);
      if (JSON.stringify(wallet) !== JSON.stringify(before)) await save(wallet);
      return Response.json({ ...wallet, prices });
    });
  } catch (e) { return fail(e); }
}

/** One order or change. Any price the browser sends for a fill is ignored. */
export async function POST(req: Request) {
  // a JSON content type cannot be sent by another website's form
  if (!req.headers.get('content-type')?.startsWith('application/json')) return Response.json({ error: 'bad request' }, { status: 415 });
  try {
    const b = await req.json();
    return await locked(async () => {
      const settled = await settleAll(await load());
      let w: JcWallet = settled.wallet;
      await save(w);   // keep what already happened, even if this order is refused
      const trade = w.positions.find(p => p.id === b.id);
      const sym: unknown = b.action === 'open' ? b.sym : trade?.sym, spot = b.action === 'open' ? b.spot === true : !!trade?.spot;
      const fs = jcMarket(sym);
      if (!fs) throw new Refused(b.action === 'open' ? 'This market cannot be traded here' : 'That trade is already closed');
      const price = settled.prices[priceKey(fs.sym, spot)] ?? (await quoteSince(fs, Date.now(), spot)).price, now = Date.now();
      const level = (v: unknown) => (v == null || v === '' ? null : Number(v));
      if (b.action === 'open') w = open(w, { sym: fs.sym, side: b.side, lev: Number(b.lev), margin: Number(b.margin), tp: level(b.tp), sl: level(b.sl), spot }, price, now);
      else if (b.action === 'close') w = close(w, b.id, price, 'Manual', now, Number(b.pct ?? 100));
      else if (b.action === 'level') w = setLevel(w, b.id, b.k, level(b.v), price, now);
      else if (b.action === 'tpPct') w = setTpPct(w, b.id, Number(b.pct));
      else throw new Refused('Unknown action');
      await save(w);
      return Response.json({ ...w, prices: { ...settled.prices, [priceKey(fs.sym, spot)]: price } });
    });
  } catch (e) { return fail(e); }
}
