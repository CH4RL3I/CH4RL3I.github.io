import { originAllowed } from '@/lib/ask/core.mjs';
import { sessionCookie } from '@/lib/insights.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const h = request.headers;
  if (!originAllowed(h.get('origin') ?? undefined, h.get('host') ?? undefined)) return new Response('Forbidden', { status: 403 });
  return new Response(null, { status: 303, headers: { Location: '/insights', 'Set-Cookie': sessionCookie('', 0), 'Cache-Control': 'no-store' } });
}
