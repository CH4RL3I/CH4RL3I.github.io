// Emilio-only login for /insights: compares the posted token with INSIGHTS_TOKEN and sets a signed session cookie.
import { createRateLimiter, readBodyCapped } from '@/lib/ask/core.mjs';
import { createSession, insightsSecret, sameOriginPost, sessionCookie, tokenMatches } from '@/lib/insights.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const limiter = createRateLimiter({ perMinute: 5, perHour: 20 });
const secret = insightsSecret(process.env);

const back = (query = '', cookie?: string) => {
  const headers = new Headers({ Location: `/insights${query}`, 'Cache-Control': 'no-store' });
  if (cookie) headers.set('Set-Cookie', cookie);
  return new Response(null, { status: 303, headers });
};

export async function POST(request: Request) {
  if (!secret) return new Response('Not found', { status: 404 });
  const h = request.headers;
  if (!sameOriginPost(h.get('origin') ?? undefined, h.get('host') ?? undefined)) return new Response('Forbidden', { status: 403 });
  const ip = h.get('x-real-ip')?.trim() || h.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (!limiter(ip).ok) return back('?e=wait');
  const read = await readBodyCapped(request.body, 1024);
  if (!('text' in read)) return back('?e=1');
  const token = new URLSearchParams(read.text).get('token') ?? '';
  if (!tokenMatches(secret, token)) return back('?e=1');
  return back('', sessionCookie(createSession(secret)));
}
