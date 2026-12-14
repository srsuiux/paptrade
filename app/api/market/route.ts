import { candles, okSymbol } from '@/lib/yahoo';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const u = new URL(req.url), symbol = u.searchParams.get('symbol') ?? '', sec = Number(u.searchParams.get('sec')) || 60;
  if (!okSymbol(symbol)) return Response.json({ error: 'bad symbol' }, { status: 400 });
  try { return Response.json({ candles: await candles(symbol, sec) }); }
  catch { return Response.json({ error: 'unavailable' }, { status: 502 }); }
}
