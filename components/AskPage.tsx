'use client';

// gappa.me/ask: a profile with Emilio's digital persona (MIRRA structure in the site's own look, Q-772 = A).
// Mobile: portrait hero with the ask bar and profile card; the chat opens as a full-screen sheet.
// Desktop: portrait left, profile and chat right.
import { useCallback, useEffect, useRef, useState } from 'react';
import { site } from '@/content/site';
import type { AskAnswer } from '@/lib/ask/contract';
import { askServer, excerpt, searchSources, splitCitations, MAX_QUESTION, type Chunk } from '@/lib/ask/client';
import { askEntry, track, trackAskOutcome, type AskEntry } from '@/lib/track';
import { GitHubIcon, LinkedInIcon } from './Icons';

const copy = site.askPage;
const c = site.contact;
const PORTRAIT = '/ask/portrait.jpg';

type Persona = { kind: 'anonymous' } | { kind: 'named'; name: string };
type Turn =
  | { id: number; q: string; kind: 'loading' }
  | { id: number; q: string; kind: 'answer'; data: AskAnswer }
  | { id: number; q: string; kind: 'passages'; hits: { chunk: Chunk }[]; notice: string | null }
  | { id: number; q: string; kind: 'message'; text: string };

function newConversationId() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const btn = 'press inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-stroke-strong bg-tile px-4 text-sm text-text transition-colors hover:border-accent-b';
const btnPrimary = 'press inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-text px-4 text-sm font-medium text-bg';

function AskBar({ value, onChange, onSubmit, placeholder, disabled, id, autoFocus }: {
  value: string; onChange: (v: string) => void; onSubmit: () => void; placeholder: string; disabled?: boolean; id: string; autoFocus?: boolean;
}) {
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
      <div className="flex items-center gap-2 rounded-xl border border-stroke-strong bg-tile py-1.5 pl-4 pr-1.5 transition-colors focus-within:border-accent-b">
        <label htmlFor={id} className="sr-only">Your question for Emilio&apos;s digital persona</label>
        <input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={MAX_QUESTION}
          enterKeyHint="send"
          autoComplete="off"
          autoFocus={autoFocus}
          placeholder={placeholder}
          // The surrounding box shows focus (focus-within border), so the input itself draws no second ring.
          style={{ outline: 'none' }}
          className="min-w-0 flex-1 bg-transparent py-2.5 text-base text-text outline-none focus-visible:outline-none placeholder:text-muted md:text-sm"
        />
        <button type="submit" disabled={disabled || !value.trim()} aria-label="Ask" className="press grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-text text-bg disabled:opacity-40">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
        </button>
      </div>
    </form>
  );
}

function Listen({ answer, signature }: { answer: string; signature: string }) {
  const [state, setState] = useState<'idle' | 'loading' | 'playing' | 'error'>('idle');
  const audio = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string | null>(null);
  const alive = useRef(true);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      abort.current?.abort();
      audio.current?.pause();
      if (url.current) URL.revokeObjectURL(url.current);
    };
  }, []);

  async function toggle() {
    if (state === 'playing') { audio.current?.pause(); setState('idle'); return; }
    if (state === 'loading') return;
    if (!url.current) {
      setState('loading');
      abort.current = new AbortController();
      try {
        const signal = AbortSignal.any([abort.current.signal, AbortSignal.timeout(20_000)]);
        const r = await fetch('/api/speak', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answer, signature }), signal });
        if (!r.ok || !r.headers.get('content-type')?.startsWith('audio/')) throw new Error('speech failed');
        const blob = await r.blob();
        if (!alive.current) return; // unmounted while loading: create nothing
        url.current = URL.createObjectURL(blob);
      } catch { if (alive.current) setState('error'); return; }
    }
    if (!alive.current) return;
    audio.current ??= new Audio(url.current);
    audio.current.onended = () => setState('idle');
    audio.current.currentTime = 0;
    try { await audio.current.play(); setState('playing'); } catch { setState('error'); }
  }
  const label = state === 'loading' ? 'Loading voice…' : state === 'playing' ? 'Stop' : state === 'error' ? 'Voice unavailable' : 'Listen in my voice';
  return (
    <button type="button" onClick={toggle} disabled={state === 'error'} className="press -my-1.5 inline-flex min-h-11 items-center py-1.5 disabled:opacity-50">
      <span className="inline-flex items-center gap-1.5 rounded-full border border-stroke-strong px-3 py-1.5 text-xs text-text">
        <span aria-hidden="true">{state === 'playing' ? '■' : '▶'}</span>{label}
      </span>
    </button>
  );
}

function AnswerBubble({ data, speech }: { data: AskAnswer; speech: boolean }) {
  const [open, setOpen] = useState(false);
  const byN = new Map(data.sources.map((s) => [s.n, s]));
  return (
    <div className="rounded-2xl rounded-bl-md border border-stroke bg-tile p-4">
      <p className={`text-[15px] leading-relaxed ${data.answerable ? 'text-text' : 'text-muted'}`}>
        {splitCitations(data.answer).map((part, i) => {
          if (typeof part === 'string') return <span key={i}>{part}</span>;
          const s = byN.get(part);
          if (!s) return null;
          return (
            <a key={i} href={s.url} target="_blank" rel="noopener" aria-label={`Source ${s.n}: ${s.repo}, ${s.section}`}
              className="mx-0.5 inline-flex h-5 min-w-5 -translate-y-0.5 items-center justify-center rounded-full bg-chip px-1 align-baseline text-[11px] text-chip-text hover:text-text">
              {s.n}
            </a>
          );
        })}
      </p>
      {(data.sources.length > 0 || (speech && data.signature)) && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {speech && data.signature && <Listen answer={data.answer} signature={data.signature} />}
          {data.sources.length > 0 && (
            <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="press -my-1.5 inline-flex min-h-11 items-center py-1.5">
              <span className="rounded-full border border-stroke-strong px-3 py-1.5 text-xs text-text">{open ? 'Hide sources' : 'Sources'}</span>
            </button>
          )}
        </div>
      )}
      {open && (
        <ol className="mt-3 space-y-2 border-t border-stroke pt-3 text-sm">
          {data.sources.map((s) => (
            <li key={s.n} className="flex gap-3">
              <span className="w-4 shrink-0 text-muted tabular-nums">{s.n}</span>
              <a href={s.url} target="_blank" rel="noopener" className="text-body hover:text-accent">
                <span className="font-medium text-text">{s.repo}</span> · {s.section} <span aria-hidden="true">↗</span>
              </a>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function PassagesBubble({ q, hits, notice }: { q: string; hits: { chunk: Chunk }[]; notice: string | null }) {
  return (
    <div className="rounded-2xl rounded-bl-md border border-stroke bg-tile p-4 text-sm">
      <p className="text-muted">{notice && `${notice} `}{hits.length ? 'Matching passages from the public write-ups:' : 'No passages match that question.'}</p>
      <ul className="mt-3 space-y-3">
        {hits.map(({ chunk }) => (
          <li key={chunk.id} className="border-l border-stroke-strong pl-3">
            <a href={chunk.url} target="_blank" rel="noopener" className="text-text hover:text-accent">
              <span className="font-medium">{chunk.repo}</span> · {chunk.section} <span aria-hidden="true">↗</span>
            </a>
            <p className="mt-1 leading-relaxed text-muted">{excerpt(chunk.text, q)}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Followup({ conversation }: { conversation: string }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<{ kind: 'idle' | 'sending' | 'done' } | { kind: 'error'; text: string }>({ kind: 'idle' });
  if (state.kind === 'done') return <p className="rounded-xl border border-stroke p-4 text-sm text-text">Thanks. Emilio will get back to you.</p>;
  async function submit() {
    if (state.kind === 'sending') return;
    setState({ kind: 'sending' });
    try {
      const r = await fetch('/api/followup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.trim(), conversation }), signal: AbortSignal.timeout(15_000) });
      if (r.ok) { setState({ kind: 'done' }); return; }
      const e = await r.json().catch(() => null);
      setState({ kind: 'error', text: typeof e?.error === 'string' ? e.error.slice(0, 140) : 'That did not work. Please try again later.' });
    } catch {
      setState({ kind: 'error', text: 'That did not work. Please try again later.' });
    }
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="rounded-xl border border-dashed border-stroke-strong p-4">
      <label htmlFor="followup-email" className="text-sm text-text">{copy.followup}</label>
      <div className="mt-3 flex gap-2">
        <input id="followup-email" type="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@company.com"
          className="min-w-0 flex-1 rounded-lg border border-stroke-strong bg-tile px-3 text-base text-text outline-none focus-visible:outline-none placeholder:text-muted focus:border-accent-b md:text-sm" />
        <button type="submit" disabled={state.kind === 'sending'} className={`${btnPrimary} disabled:opacity-50`}>Send</button>
      </div>
      <p className="mt-2 text-xs text-muted">
        {state.kind === 'error' ? state.text : copy.followupNote} <a href="/privacy.html" className="underline underline-offset-4 hover:text-text">Privacy</a>
      </p>
    </form>
  );
}

function Chat({ answersEnabled, speechEnabled, followupEnabled, entry, pending, onConsumed, onClose }: {
  answersEnabled: boolean; speechEnabled: boolean; followupEnabled: boolean; entry: AskEntry; pending: string | null; onConsumed: () => void; onClose: () => void;
}) {
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => { back.current?.focus({ preventScroll: true }); }, []);
  const [persona, setPersona] = useState<Persona | null>(null);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [queued, setQueued] = useState<string | null>(pending);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState('');
  const conversation = useRef<string>('');
  const nextId = useRef(1);
  const end = useRef<HTMLDivElement>(null);
  const busy = turns.some((t) => t.kind === 'loading');

  useEffect(() => { end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); }, [turns.length, persona]);
  useEffect(() => { if (pending) { setQueued(pending); onConsumed(); } }, [pending, onConsumed]);

  async function send(raw: string, who: Persona) {
    const text = raw.replace(/\s+/g, ' ').trim();
    if (!text || busy) return;
    conversation.current ||= newConversationId();
    const id = nextId.current++;
    const set = (t: Turn) => setTurns((all) => all.map((x) => (x.id === id ? t : x)));
    setTurns((all) => [...all, { id, q: text, kind: 'loading' }]);
    setQ('');
    const meta = { conversation: conversation.current, entry, ...(who.kind === 'named' ? { name: who.name } : {}) };
    const r = await askServer(text, answersEnabled, meta);
    if (r.kind === 'answer') {
      trackAskOutcome(r.data.answerable ? 'answer' : 'no_match', 'ask-page', entry);
      return set({ id, q: text, kind: 'answer', data: r.data });
    }
    if (r.kind === 'invalid') {
      trackAskOutcome('error', 'ask-page', entry);
      return set({ id, q: text, kind: 'message', text: r.message });
    }
    const { hits, notice, outcome } = await searchSources(text, r.kind);
    trackAskOutcome(outcome, 'ask-page', entry);
    if (!hits) return set({ id, q: text, kind: 'message', text: 'The project index could not load. Please try again.' });
    set({ id, q: text, kind: 'passages', hits, notice });
  }

  function choose(p: Persona) {
    setPersona(p);
    setNaming(false);
    if (queued) { const first = queued; setQueued(null); send(first, p); }
  }

  // The follow-up box needs a logged conversation with a real answer (the server checks the same).
  const answered = turns.some((t) => t.kind === 'answer' && t.data.answerable);

  return (
    <section aria-label="Chat with Emilio's digital persona" onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }} className="fixed inset-0 z-50 flex flex-col bg-bg lg:static lg:inset-auto lg:z-auto lg:h-[min(760px,calc(100dvh-6rem))] lg:rounded-2xl lg:border lg:border-stroke">
      <header className="flex items-center gap-3 border-b border-stroke px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button ref={back} type="button" onClick={onClose} aria-label="Back to profile" className="press grid h-11 w-11 place-items-center rounded-lg text-muted hover:text-text">←</button>
        <img src={PORTRAIT} alt="" className="h-9 w-9 rounded-full border border-stroke-strong object-cover" />
        <div className="min-w-0">
          <p className="display truncate text-[15px] text-text">{c.name}</p>
          <p className="truncate text-xs text-muted">answers from his public write-ups</p>
        </div>
        <span className="ml-auto shrink-0 rounded-full bg-chip px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.1em] text-chip-text">Digital persona</span>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-5 md:px-6" aria-live="polite" aria-busy={busy}>
        <h2 className="display text-2xl leading-tight text-text">{copy.greeting}</h2>
        <p className="mt-3 text-[15px] leading-relaxed text-body">{copy.intro}</p>

        {!persona && !naming && (
          <div className="mt-5 grid grid-cols-2 gap-2">
            <button type="button" className={btn} onClick={() => choose({ kind: 'anonymous' })}>Stay anonymous</button>
            <button type="button" className={btnPrimary} onClick={() => setNaming(true)}>Use my name</button>
          </div>
        )}
        {!persona && naming && (
          <form className="mt-5 flex gap-2" onSubmit={(e) => { e.preventDefault(); const n = name.replace(/\s+/g, ' ').trim(); if (n) choose({ kind: 'named', name: n.slice(0, 60) }); }}>
            <label htmlFor="persona-name" className="sr-only">Your name</label>
            <input id="persona-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" autoFocus placeholder="Your name"
              className="min-w-0 flex-1 rounded-lg border border-stroke-strong bg-tile px-3 text-base text-text outline-none focus-visible:outline-none placeholder:text-muted focus:border-accent-b md:text-sm" />
            <button type="submit" disabled={!name.trim()} className={`${btnPrimary} disabled:opacity-40`}>Continue</button>
          </form>
        )}
        {persona && (
          <p className="mt-4 text-xs text-muted">{persona.kind === 'named' ? `Chatting as ${persona.name}.` : 'Chatting anonymously.'}</p>
        )}
        {!persona && queued && <p className="mt-4 text-sm text-muted">Your question is ready: “{queued}”</p>}

        {persona && turns.length === 0 && (
          <div className="mt-5 flex flex-wrap gap-2">
            {copy.examples.map((ex) => (
              <button key={ex} type="button" onClick={() => send(ex, persona)} className="press -my-2 py-2 text-left">
                <span className="block rounded-full bg-chip px-3 py-1.5 text-xs font-medium text-chip-text hover:text-text">{ex}</span>
              </button>
            ))}
          </div>
        )}

        <ol className="mt-4 space-y-4">
          {turns.map((t) => (
            <li key={t.id} className="space-y-3">
              <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-chip px-3.5 py-2.5 text-[15px] text-text">{t.q}</p>
              {t.kind === 'loading' && (
                <div className="w-1/2 overflow-hidden rounded-full" aria-label="Reading the write-ups"><div className="ask-bar h-[2px] w-1/2" style={{ background: 'var(--accent-grad)' }} /></div>
              )}
              {t.kind === 'answer' && <AnswerBubble data={t.data} speech={speechEnabled} />}
              {t.kind === 'passages' && <PassagesBubble q={t.q} hits={t.hits} notice={t.notice} />}
              {t.kind === 'message' && <p className="text-sm text-muted">{t.text}</p>}
            </li>
          ))}
        </ol>

        {answered && followupEnabled && conversation.current && <div className="mt-6"><Followup conversation={conversation.current} /></div>}
        <div ref={end} />
      </div>

      {persona && (
        <footer className="border-t border-stroke pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-3 md:px-6">
          <AskBar id="chat-input" value={q} onChange={setQ} onSubmit={() => send(q, persona)} placeholder={turns.length ? 'Ask a follow-up' : copy.askPlaceholder} disabled={busy} autoFocus />
          <p className="mt-2 text-center text-[11px] text-muted">{copy.note} <a href="/privacy.html" className="underline underline-offset-4 hover:text-text">Privacy</a></p>
        </footer>
      )}
    </section>
  );
}

function QrDialog({ dialog }: { dialog: React.RefObject<HTMLDialogElement | null> }) {
  return (
    <dialog ref={dialog} aria-label="Contact QR code" className="m-auto rounded-2xl border border-stroke-strong bg-surface p-6 text-center text-body backdrop:bg-black/60"
      onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}>
      <img src="/contact/qr.svg" alt={`QR code with the contact card of ${c.name}`} width={240} height={240} className="mx-auto h-60 w-60 rounded-lg" />
      <p className="mt-4 max-w-60 text-sm">{copy.qr}</p>
      <div className="mt-4 flex justify-center gap-2">
        <a href="/emilio-gappa.vcf" download data-track-contact="vcard" className={btn}>Download .vcf</a>
        <button type="button" className={btnPrimary} onClick={() => dialog.current?.close()}>Close</button>
      </div>
    </dialog>
  );
}

function Links({ onQr, compact }: { onQr: () => void; compact?: boolean }) {
  return (
    <div className={compact ? 'grid grid-cols-[1.6fr_1fr_1fr_1fr] gap-2' : 'flex flex-wrap gap-2'}>
      <a href={`mailto:${c.email}`} className={btnPrimary}>Email me</a>
      <a href={c.linkedin} target="_blank" rel="noopener" data-track-contact="linkedin" aria-label="LinkedIn" className={btn}>
        <LinkedInIcon className="h-4 w-4" />{!compact && 'LinkedIn'}
      </a>
      <a href={c.github} target="_blank" rel="noopener" aria-label="GitHub" className={btn}>
        <GitHubIcon className="h-4 w-4" />{!compact && 'GitHub'}
      </a>
      {compact
        ? <button type="button" onClick={onQr} aria-label="Contact QR code" className={btn}>QR</button>
        : <a href="/emilio-gappa.vcf" download data-track-contact="vcard" className={btn}>Save contact</a>}
    </div>
  );
}

export function AskPage({ answersEnabled, speechEnabled, followupEnabled }: { answersEnabled: boolean; speechEnabled: boolean; followupEnabled: boolean }) {
  const [entry, setEntry] = useState<AskEntry>('direct');
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [bar, setBar] = useState('');
  const qr = useRef<HTMLDialogElement>(null);
  // One chat at a time: in the right column on desktop, as a full-screen sheet on phones.
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const update = () => setDesktop(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const e = askEntry(window.location.search);
    setEntry(e);
    track('ask_page_open', { entry: e });
  }, []);

  const opener = useRef<HTMLElement | null>(null);
  const consumed = useCallback(() => setPending(null), []);
  function close() {
    setOpen(false);
    setPending(null);
    requestAnimationFrame(() => {
      const el = opener.current;
      // The opener may be gone or disabled now (the send button empties with the bar): fall back to the ask bar.
      const target = el && el.isConnected && !el.matches(':disabled') ? el : document.getElementById(desktop ? 'desk-input' : 'hero-input');
      target?.focus({ preventScroll: true });
    });
  }
  function start(question?: string) {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const text = question?.replace(/\s+/g, ' ').trim();
    if (text) setPending(text);
    setBar('');
    setOpen(true);
  }

  return (
    <div className="mx-auto min-h-dvh max-w-6xl lg:grid lg:grid-cols-[minmax(0,440px)_1fr] lg:gap-14 lg:px-12 lg:py-12">
      {/* Portrait: full-bleed hero on phones, a tall card on desktop. */}
      <div inert={open && !desktop} className="relative min-h-[100dvh] lg:sticky lg:top-12 lg:h-[calc(100dvh-6rem)] lg:max-h-[820px] lg:min-h-0">
        {/* Phones: the portrait at its own square shape on top, fading into the page; desktop: a tall card. */}
        <div className="absolute inset-x-0 top-0 h-[max(50dvh,calc(100dvh-300px))] w-full lg:inset-0 lg:h-full">
          <img src={PORTRAIT} alt={`Portrait of ${c.name}`} className="h-full w-full object-cover object-[center_25%] lg:rounded-2xl lg:border lg:border-stroke" />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(11,17,27,0)_45%,rgba(11,17,27,0.7)_78%,var(--bg)_100%)] lg:rounded-2xl lg:bg-[linear-gradient(180deg,rgba(11,17,27,0)_70%,rgba(11,17,27,0.7)_100%)]" aria-hidden="true" />
        </div>
        <div className="absolute left-[max(1rem,env(safe-area-inset-left))] right-[max(1rem,env(safe-area-inset-right))] top-[max(1rem,env(safe-area-inset-top))] flex justify-between lg:hidden">
          <a href="/" className="press inline-flex min-h-11 items-center rounded-full border border-white/25 bg-bg/50 px-4 text-xs text-text backdrop-blur">gappa.me</a>
          <a href="/emilio-gappa.vcf" download data-track-contact="vcard" className="press inline-flex min-h-11 items-center rounded-full border border-white/25 bg-bg/50 px-4 text-xs text-text backdrop-blur">Save contact</a>
        </div>
        <p className="absolute bottom-4 left-4 hidden items-center gap-2 text-xs text-text lg:flex">
          <span className="h-[7px] w-[7px] rounded-full bg-[#5bd38a] shadow-[0_0_0_3px_rgba(91,211,138,0.18)]" aria-hidden="true" />{c.place}
        </p>

        {/* Phone: everything sits on the lower part of the portrait. */}
        <div className="absolute bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))] right-[max(1rem,env(safe-area-inset-right))] lg:hidden">
          <p className="mb-2.5 ml-1 flex items-center gap-2 text-xs text-text">
            <span className="h-[7px] w-[7px] rounded-full bg-[#5bd38a] shadow-[0_0_0_3px_rgba(91,211,138,0.18)]" aria-hidden="true" />{c.place.split(',')[0]} · {copy.availability}
          </p>
          <AskBar id="hero-input" value={bar} onChange={setBar} onSubmit={() => start(bar)} placeholder={copy.askPlaceholder} />
          <div className="mt-2.5 rounded-2xl border border-stroke bg-surface p-3.5">
            <div className="flex items-center gap-3">
              <img src={PORTRAIT} alt="" className="h-10 w-10 rounded-full border border-stroke-strong object-cover" />
              <div className="min-w-0">
                <h1 className="display text-[17px] leading-tight text-text">{c.name}</h1>
                <p className="mt-0.5 text-[12.5px] text-body">{c.role} · {c.title}</p>
              </div>
            </div>
            <div className="mt-3"><Links compact onQr={() => qr.current?.showModal()} /></div>
          </div>
          <p className="mt-2 flex items-center justify-between px-1 text-xs text-muted">
            <a href="/" className="inline-flex min-h-11 items-center hover:text-text">Portfolio and CV ↗</a>
            <span className="flex gap-3">
              <a href="/privacy.html" className="inline-flex min-h-11 min-w-11 items-center justify-center hover:text-text">Privacy</a>
              <a href="/terms" className="inline-flex min-h-11 min-w-11 items-center justify-center hover:text-text">Terms</a>
            </span>
          </p>
        </div>
      </div>

      {/* Desktop: profile, or the chat once it is open. */}
      <main className="lg:pt-6">
        {!open && (
          <div className="hidden lg:block">
            <p className="label">Ask my digital persona</p>
            <h1 className="display mt-3 text-5xl leading-none text-text">{c.name}</h1>
            <p className="mt-3 text-base text-body">{c.role} · {c.title} · {copy.availability}</p>
            <div className="mt-8 max-w-xl">
              <AskBar id="desk-input" value={bar} onChange={setBar} onSubmit={() => start(bar)} placeholder={copy.askPlaceholder} />
              <div className="mt-4 flex flex-wrap gap-2">
                {copy.examples.map((ex) => (
                  <button key={ex} type="button" onClick={() => start(ex)} className="press -my-2 py-2 text-left">
                    <span className="block rounded-full bg-chip px-3 py-1.5 text-xs font-medium text-chip-text hover:text-text">{ex}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-8"><Links onQr={() => qr.current?.showModal()} /></div>
            <div className="mt-10 flex items-center gap-4">
              <img src="/contact/qr.svg" alt={`QR code with the contact card of ${c.name}`} width={88} height={88} className="h-22 w-22 rounded-lg" />
              <p className="max-w-xs text-sm text-body">{copy.qr}</p>
            </div>
            <p className="mt-12 text-xs text-muted">
              The chat answers from public write-ups and is labelled as a digital persona. <a href="/" className="underline underline-offset-4 hover:text-text">Portfolio</a> · <a href="/privacy.html" className="underline underline-offset-4 hover:text-text">Privacy</a> · <a href="/terms" className="underline underline-offset-4 hover:text-text">Terms</a>
            </p>
          </div>
        )}
        {/* One chat instance: a full-screen sheet on phones (fixed), the right column on desktop. */}
        {open && <Chat answersEnabled={answersEnabled} speechEnabled={speechEnabled} followupEnabled={followupEnabled} entry={entry} pending={pending} onConsumed={consumed} onClose={close} />}
      </main>
      <QrDialog dialog={qr} />
    </div>
  );
}
