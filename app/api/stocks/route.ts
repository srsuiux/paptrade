import { lookup, search } from '@/lib/yahoo';

export const dynamic = 'force-dynamic';

/** /api/stocks?q=apple  -> matches.   /api/stocks?check=AAPL  -> the stock, or an error message. */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams, check = p.get('check')?.toUpperCase(), q = p.get('q')?.trim().slice(0, 40);
  if (check) {
    if (!/^[A-Z0-9.\-]{1,10}$/.test(check)) return Response.json({ error: 'Use a stock ticker such as AAPL.' }, { status: 400 });
    const r = await lookup(check);
    if (!r) return Response.json({ error: `No stock or ETF found for ${check}.` }, { status: 404 });
    return Response.json(r, { status: 'error' in r ? 422 : 200 });
  }
  if (q) { try { return Response.json(await search(q)); } catch { return Response.json([], { status: 502 }); } }
  return Response.json([]);
}
