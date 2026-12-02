import { deriveForwardLog } from '@/lib/honest-odds/forward-log.mjs';
import { FORWARD_FILES, FORWARD_LOG_RAW } from '@/content/honest-odds';

export type ForwardLog = ReturnType<typeof deriveForwardLog>;
export type ForwardLogState = { ok: true; data: ForwardLog } | { ok: false };

/** Revalidate about hourly; the log's GitHub Action runs once a day (06:17 UTC). */
export const FORWARD_REVALIDATE = 3600;
const MAX_BYTES = 5_000_000;

async function fetchText(name: string) {
  const res = await fetch(`${FORWARD_LOG_RAW}/${name}`, {
    next: { revalidate: FORWARD_REVALIDATE, tags: ['honest-odds-forward-log'] },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`forward-log ${name}: HTTP ${res.status}`);
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new Error(`forward-log ${name}: too large`);
  return text;
}

async function readFiles() {
  // Local fixtures for the few/many-resolved designs. NODE_ENV is inlined at build time, so a production
  // bundle drops this branch together with the import, and the fixture env var does nothing there.
  if (process.env.NODE_ENV === 'development' && process.env.HONEST_ODDS_FIXTURE) {
    const { readFixture } = await import('./dev-fixture');
    return readFixture(process.env.HONEST_ODDS_FIXTURE);
  }
  const [summary, picks, results, runs] = await Promise.all(FORWARD_FILES.map(fetchText));
  return { summary: JSON.parse(summary) as unknown, picks, results, runs };
}

/**
 * The live forward log. On failure during `next build` (or in development) the page renders its
 * "live data unavailable" state, so the rest of the site still builds. On failure during a later
 * revalidation it throws: Next.js then keeps serving the last good page and retries on the next request.
 */
export async function loadForwardLog(): Promise<ForwardLogState> {
  try {
    return { ok: true, data: deriveForwardLog(await readFiles()) };
  } catch (error) {
    if (process.env.NEXT_PHASE === 'phase-production-build' || process.env.NODE_ENV !== 'production') {
      console.warn(`honest-odds forward log unavailable: ${error instanceof Error ? error.message : String(error)}`);
      return { ok: false };
    }
    throw error;
  }
}
