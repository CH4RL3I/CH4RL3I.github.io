// Thin Next.js adapter around lib/ask/speak.mjs; all logic and tests live in the core.
import { askBudgetConfig } from '@/lib/ask/budget.mjs';
import { createRateLimiter, readBodyCapped } from '@/lib/ask/core.mjs';
import { createCharBudget, handleSpeak, SPEAK_LIMITS, speakConfig } from '@/lib/ask/speak.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 20;

const config = speakConfig(process.env);
const limiter = createRateLimiter({ perMinute: SPEAK_LIMITS.ratePerMinute, perHour: SPEAK_LIMITS.ratePerHour });
const store = askBudgetConfig(process.env);
// Without the shared store (local development only) the per-instance limiter is the only guard.
const reserveChars = store
  ? createCharBudget({ url: store.url, token: store.token, limit: config?.dailyChars ?? 0, keyPrefix: store.keyPrefix.replace(':ask:', ':speak:') })
  : store === undefined
    ? async (_chars: number, _ip?: string) => ({ ok: true })
    : null;

async function run(request: Request): Promise<Response> {
  const h = request.headers;
  const ip = h.get('x-real-ip')?.trim() || h.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  const readBody = async () => {
    const declared = Number(h.get('content-length') ?? 0) || 0;
    if (declared > SPEAK_LIMITS.maxBody) return { body: undefined, rawLength: declared };
    const read = await readBodyCapped(request.body, SPEAK_LIMITS.maxBody);
    if ('text' in read) return { body: read.text, rawLength: new TextEncoder().encode(read.text).length };
    if (read.error === 'too-large') return { body: undefined, rawLength: SPEAK_LIMITS.maxBody + 1 };
    return { body: '', rawLength: 0 };
  };
  const out = await handleSpeak(
    { method: request.method, origin: h.get('origin') ?? undefined, host: h.get('host') ?? undefined, ip, readBody },
    { config, fetch, limiter, reserveChars },
  );
  const body = out.body === null ? null : out.body instanceof ArrayBuffer ? out.body : JSON.stringify(out.body);
  return new Response(body, { status: out.status, headers: out.headers });
}

export const POST = run;
export const OPTIONS = run;
