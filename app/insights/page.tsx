// Emilio-only: what visitors asked his digital persona on /ask (Q-771 = A). Server-rendered, never cached.
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { askBudgetConfig, createGenerationBudget } from '@/lib/ask/budget.mjs';
import { logConfig, readConversations, summarise } from '@/lib/ask/log.mjs';
import { insightsSecret, SESSION_COOKIE, sessionValid, summaries } from '@/lib/insights.mjs';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Insights · gappa.me', robots: { index: false, follow: false } };

type Turn = { t: number; q: string; a: string; o: string; e: 'signature' | 'qr' | 'direct'; n?: string };

const ENTRY_LABEL = { signature: 'Email signature', qr: 'QR code', direct: 'Direct' } as const;
const OUTCOME_LABEL: Record<string, string> = { answer: 'answered', no_match: 'no match', off_topic: 'off topic', rate_limited: 'limit reached', error: 'error' };
const when = (t: number) => new Date(t).toLocaleString('en-GB', { timeZone: 'Europe/Lisbon', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function Login({ error }: { error?: string }) {
  return (
    <main className="mx-auto max-w-sm px-6 py-24">
      <h1 className="display text-3xl text-text">Insights</h1>
      <form action="/api/insights/login" method="post" className="mt-8 space-y-3">
        <label htmlFor="token" className="label block">Access token</label>
        <input id="token" name="token" type="password" autoComplete="current-password" required maxLength={256}
          className="w-full rounded-md border border-stroke-strong bg-tile px-3 py-3 text-text outline-none focus:border-accent-b" />
        <button type="submit" className="press w-full rounded-md bg-text px-4 py-3 text-sm font-medium text-bg">Open</button>
        {error && <p className="text-sm text-muted">{error === 'wait' ? 'Too many attempts. Try again in a minute.' : 'That token did not match.'}</p>}
      </form>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-md border border-stroke bg-tile p-4">
      <p className="label">{label}</p>
      <p className="display mt-1 text-2xl text-text tabular-nums">{value}</p>
    </div>
  );
}

export default async function Insights({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const secret = insightsSecret(process.env);
  if (!secret) return <main className="mx-auto max-w-sm px-6 py-24 text-muted">Insights are not configured.</main>;
  const jar = await cookies();
  if (!sessionValid(secret, jar.get(SESSION_COOKIE)?.value)) {
    const e = (await searchParams).e;
    return <Login error={typeof e === 'string' ? e : undefined} />;
  }

  const budget = askBudgetConfig(process.env);
  const store = logConfig(budget);
  if (!store) return <main className="mx-auto max-w-sm px-6 py-24 text-muted">The conversation store is not configured here.</main>;

  let conversations: { id: string; turns: Turn[]; email?: string }[] & { total?: number };
  try {
    conversations = (await readConversations(store)) as { id: string; turns: Turn[]; email?: string }[] & { total?: number };
  } catch {
    return <main className="mx-auto max-w-sm px-6 py-24 text-muted">The conversation store did not answer. Reload in a moment.</main>;
  }
  const stats = summarise(conversations);
  const lines = await summaries(conversations, {
    store,
    apiKey: process.env.GEMINI_API_KEY?.trim(),
    model: process.env.GEMINI_MODEL || undefined,
    reserveGeneration: budget ? createGenerationBudget(budget) : undefined,
  });

  return (
    <main className="mx-auto max-w-3xl px-6 py-16 md:py-24">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="label">Digital persona · last 90 days</p>
          <h1 className="display mt-2 text-4xl text-text">Insights</h1>
        </div>
        <form action="/api/insights/logout" method="post">
          <button type="submit" className="press min-h-11 rounded-full border border-stroke px-4 text-xs text-text">Sign out</button>
        </form>
      </div>

      {(conversations.total ?? 0) > conversations.length && (
        <p className="mt-6 text-sm text-muted">Counts below cover the newest {conversations.length} of {conversations.total} conversations.</p>
      )}
      <div className="mt-10 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Conversations" value={conversations.total ?? stats.conversations} />
        <Stat label="Questions" value={stats.questions} />
        <Stat label="With a name" value={stats.named} />
        <Stat label="Answered" value={(stats.byOutcome as Record<string, number>).answer ?? 0} />
      </div>

      <h2 className="label mt-12">Source</h2>
      <div className="mt-3 grid grid-cols-3 gap-3">
        {(Object.keys(ENTRY_LABEL) as (keyof typeof ENTRY_LABEL)[]).map((k) => <Stat key={k} label={ENTRY_LABEL[k]} value={stats.byEntry[k]} />)}
      </div>

      {stats.top.length > 0 && (
        <>
          <h2 className="label mt-12">Asked more than once</h2>
          <ol className="mt-3 space-y-2">
            {stats.top.map((x) => (
              <li key={x.q} className="flex gap-3 text-sm"><span className="w-6 shrink-0 text-muted tabular-nums">{x.count}×</span><span className="text-text">{x.q}</span></li>
            ))}
          </ol>
        </>
      )}

      <h2 className="label mt-12">Conversations</h2>
      {conversations.length === 0 && <p className="mt-3 text-sm text-muted">No conversations yet.</p>}
      <ul className="mt-3 space-y-3">
        {conversations.map((c) => {
          const first = c.turns[0];
          const name = c.turns.find((t) => t.n)?.n;
          return (
            <li key={c.id} className="rounded-md border border-stroke bg-tile">
              <details>
                <summary className="cursor-pointer list-none p-4">
                  <p className="text-text">{lines.get(c.id) ?? first.q}</p>
                  <p className="mt-1 text-xs text-muted">
                    {name ?? 'Anonymous'}{c.email && <> · <a href={`mailto:${encodeURIComponent(c.email)}`} className="text-text underline underline-offset-4">{c.email}</a></>} · {ENTRY_LABEL[first.e] ?? first.e} · {c.turns.length} {c.turns.length === 1 ? 'question' : 'questions'} · {when(c.turns[c.turns.length - 1].t)}
                  </p>
                </summary>
                <ol className="space-y-4 border-t border-stroke p-4">
                  {c.turns.map((t, i) => (
                    <li key={i} className="text-sm">
                      <p className="text-text">{t.q}</p>
                      {t.a && <p className="mt-1 leading-relaxed text-muted">{t.a}</p>}
                      <p className="label mt-1">{OUTCOME_LABEL[t.o] ?? t.o} · {when(t.t)}</p>
                    </li>
                  ))}
                </ol>
              </details>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
