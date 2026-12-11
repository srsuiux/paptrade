// Server side, because news sites do not allow the browser to read their feeds directly.
import { fetchNews } from '@/lib/news';

export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json(await fetchNews(), { headers: { 'Cache-Control': 'no-store' } });
}
