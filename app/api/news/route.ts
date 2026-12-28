// Server side, because news sites do not allow the browser to read their feeds directly.
import { fetchNews } from '@/lib/news';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const scope = new URL(req.url).searchParams.get('scope') === 'markets' ? 'markets' : 'crypto';
  return Response.json(await fetchNews<string>(scope), { headers: { 'Cache-Control': 'no-store' } });
}
