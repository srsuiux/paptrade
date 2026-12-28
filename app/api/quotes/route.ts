import { okSymbol, quote } from '@/lib/yahoo';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const list = (new URL(req.url).searchParams.get('symbols') ?? '').split(',').filter(okSymbol).slice(0, 60);
  const out: Record<string, Awaited<ReturnType<typeof quote>>> = {};
  await Promise.all(list.map(async s => { try { out[s] = await quote(s); } catch { /* leave it out */ } }));
  return Response.json(out);
}
