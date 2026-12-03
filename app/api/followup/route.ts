// Thin Next.js adapter around lib/ask/followup.mjs.
import { askBudgetConfig } from '@/lib/ask/budget.mjs';
import { createRateLimiter, readBodyCapped } from '@/lib/ask/core.mjs';
import { FOLLOWUP_LIMITS, followupConfig, handleFollowup } from '@/lib/ask/followup.mjs';
import { logConfig } from '@/lib/ask/log.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 15;

const config = followupConfig(process.env);
const store = logConfig(askBudgetConfig(process.env));
const limiter = createRateLimiter({ perMinute: FOLLOWUP_LIMITS.perMinute, perHour: FOLLOWUP_LIMITS.perHour });

async function run(request: Request): Promise<Response> {
  const h = request.headers;
  const ip = h.get('x-real-ip')?.trim() || h.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  const readBody = async () => {
    const declared = Number(h.get('content-length') ?? 0) || 0;
    if (declared > FOLLOWUP_LIMITS.maxBody) return { body: undefined, rawLength: declared };
    const read = await readBodyCapped(request.body, FOLLOWUP_LIMITS.maxBody);
    if ('text' in read) return { body: read.text, rawLength: new TextEncoder().encode(read.text).length };
    if (read.error === 'too-large') return { body: undefined, rawLength: FOLLOWUP_LIMITS.maxBody + 1 };
    return { body: '', rawLength: 0 };
  };
  const out = await handleFollowup(
    { method: request.method, origin: h.get('origin') ?? undefined, host: h.get('host') ?? undefined, ip, readBody },
    { config, store, limiter, fetch },
  );
  return new Response(out.body === null ? null : JSON.stringify(out.body), { status: out.status, headers: out.headers });
}

export const POST = run;
export const OPTIONS = run;
