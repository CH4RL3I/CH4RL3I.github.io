import type { Metadata } from 'next';
import { LegalLine } from '@/components/LegalLine';
import { BACKTEST, HONEST_ODDS_PATH, honestOddsLinks, polymarketUrl } from '@/content/honest-odds';
import { dateStamp, dateText, dateTimeStamp, percent, shortDate, signed } from '@/lib/honest-odds/forward-log.mjs';
import { loadForwardLog, type ForwardLog } from '@/lib/honest-odds/load';
import { ForwardChart } from './ForwardChart';
import './honest-odds.css';

// Regenerate about hourly (ISR). Keep in step with FORWARD_REVALIDATE in lib/honest-odds/load.ts.
export const revalidate = 3600;

const title = 'honest-odds forward test · Emilio Gappa';
const description = 'A betting rule from a Polymarket calibration study, frozen on 2 December 2026 and scored in public on markets that had not resolved yet. Paper trading only.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: HONEST_ODDS_PATH },
  openGraph: { title, description, url: HONEST_ODDS_PATH, type: 'article', images: [{ url: '/og.png', width: 1200, height: 630, alt: 'Emilio Gappa portfolio' }] },
  twitter: { card: 'summary_large_image', title, description, images: ['/og.png'] },
};

/** Rows per ledger list; the full log is one click away in picks.csv. */
const LEDGER_ROWS = 20;
const link = 'inline-flex min-h-11 items-center text-sm text-text underline decoration-stroke-strong underline-offset-4 transition-colors hover:text-accent';

export default async function HonestOddsPage() {
  const state = await loadForwardLog();
  return (
    <main id="content" className="mx-auto max-w-screen-lg px-6 pb-20 pt-6 md:px-12 md:pt-10">
      <a href="/#work-honest-odds" className="press inline-flex min-h-11 items-center gap-2 text-sm text-body hover:text-text">← Back to honest-odds</a>
      {state.ok ? <Live data={state.data} /> : <Unavailable />}
      <LegalLine className="mt-6" />
    </main>
  );
}

function Intro({ stamp }: { stamp: string }) {
  return (
    <header className="max-w-3xl pb-10 pt-10 sm:pt-14">
      <p className="label">honest-odds · Forward test</p>
      <h1 className="display mt-4 text-4xl leading-tight text-text sm:text-5xl">A frozen rule, scored before the markets resolve.</h1>
      <p className="mt-5 max-w-2xl text-base leading-relaxed text-body sm:text-lg">
        My study of 2,946 resolved Polymarket markets found prices close to calibrated. A rule that bets on the small mispricing that is left made +0.047 per contract over 283 backtest bets, but its 95% confidence interval after costs still included zero. On 2 December 2026 I froze that rule. Each day a GitHub Action lets it pick markets that close in 7 to 8 days, one contract per pick, and commits the picks to a public branch before they resolve. Paper trading only: no money is placed, and none of this is investment advice.
      </p>
      <p className="label mt-6 text-accent">{stamp}</p>
    </header>
  );
}

function Unavailable() {
  return (
    <>
      <Intro stamp="Forward test · Live data unavailable" />
      <section aria-labelledby="ho-unavailable" className="border-t border-stroke pt-6">
        <h2 id="ho-unavailable" className="display text-xl text-text">The live log could not be read.</h2>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed">
          This page reads the picks and results from GitHub and could not reach them when it was built. It tries again within the hour. The log itself is public:
        </p>
        <ProofLinks />
        <p className="mt-6 max-w-2xl text-sm leading-relaxed">
          Backtest for comparison: {signed(BACKTEST.mean)} per contract (95% CI {signed(BACKTEST.ciLo)} to {signed(BACKTEST.ciHi)}), hit rate {percent(BACKTEST.hitRate, 1)}, {BACKTEST.nBets} bets.
        </p>
      </section>
    </>
  );
}

function ProofLinks() {
  const items = [
    ['picks.csv', honestOddsLinks.picks],
    ['results.csv', honestOddsLinks.results],
    ['runs.csv', honestOddsLinks.runs],
    ['Commit history of the log', honestOddsLinks.commits],
    ['The frozen rule (rule.json)', honestOddsLinks.rule],
    ['Study results (results.md)', honestOddsLinks.results_md],
  ] as const;
  return (
    <ul className="mt-3 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
      {items.map(([label, href]) => (
        <li key={href}>
          <a href={href} className={link}>{label} <span aria-hidden="true" className="ml-2">↗</span></a>
        </li>
      ))}
    </ul>
  );
}

function Live({ data }: { data: ForwardLog }) {
  const { summary: s, series, ledger, nextResolution } = data;
  const nResolved = s.nResolved;
  const settled = ledger.filter((p) => p.state !== 'open').sort((a, b) => (b.resolvedTime ?? 0) - (a.resolvedTime ?? 0) || b.index - a.index);
  const open = ledger.filter((p) => p.state === 'open').sort((a, b) => a.endDate - b.endDate || a.index - b.index);
  const resolvedRows = settled.slice(0, LEDGER_ROWS);
  const openRows = open.slice(0, LEDGER_ROWS);
  const resolvedTotal = settled.length;
  const openTotal = open.length;
  const alt = nResolved
    ? 'Running mean profit per contract over ' + nResolved + ' resolved picks, ending at ' + signed(series[series.length - 1].mean) + (s.ciLo !== null ? ' with a 95% confidence interval of ' + signed(s.ciLo) + ' to ' + signed(s.ciHi) : '') + '. Backtest mean ' + signed(BACKTEST.mean) + '. The verdict comes after ' + s.verdictAfter + ' resolved picks.'
    : 'No pick has resolved yet' + (nextResolution !== null ? '; the first ones close from ' + dateText(nextResolution) : '') + '. The chart shows only the backtest mean of ' + signed(BACKTEST.mean) + ' and the verdict mark at ' + s.verdictAfter + ' resolved picks.';
  return (
    <>
      <Intro stamp={'Forward test · Day ' + data.day + ' · Last updated ' + dateStamp(data.lastRun)} />

      <section aria-label="Headline figures" className="ho-columns grid border-t border-stroke lg:grid-cols-4">
        <Figure className="lg:col-span-2" meta={['Profit per contract', '95% CI', 'n=' + nResolved]} value={signed(s.mean)} empty={s.mean === null}>
          <BandBar mean={s.mean} lo={s.ciLo} hi={s.ciHi} />
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted">
            {s.mean === null ? 'Needs resolved picks. ' : s.ciLo !== null ? '95% CI ' + signed(s.ciLo) + ' to ' + signed(s.ciHi) + '. ' : ''}
            Average profit of a contract that pays $1 if right, after the 1¢ spread and 2% fee. Backtest {signed(BACKTEST.mean)} over {BACKTEST.nBets} bets.
          </p>
        </Figure>
        <Figure meta={['Hit rate']} value={percent(s.hitRate)} empty={s.hitRate === null}>
          <p className="mt-4 text-sm leading-relaxed text-muted">Share of resolved picks that made money. Backtest {percent(BACKTEST.hitRate, 1)}.</p>
        </Figure>
        <Figure meta={['Resolved picks']} value={String(nResolved)} unit={'/' + s.verdictAfter}>
          <p className="mt-4 text-sm leading-relaxed text-muted">
            {s.status === 'verdict' ? 'Past the ' + s.verdictAfter + ' needed for the verdict. ' : 'The verdict comes after ' + s.verdictAfter + '. '}
            {s.nOpen} open{s.nVoid ? ', ' + s.nVoid + ' void' : ''}.
          </p>
        </Figure>
      </section>

      <section aria-labelledby="ho-chart" className="mt-6 pt-8">
        <h2 id="ho-chart" className="display text-xl text-text">Running profit per contract</h2>
        <figure className="mt-6">
          <div className="hidden lg:block"><ForwardChart layout="wide" series={series} verdictAfter={s.verdictAfter} frozenAt={s.frozenAt as string} nextResolution={nextResolution} ci={{ lo: s.ciLo, hi: s.ciHi }} /></div>
          <div className="max-w-[560px] lg:hidden"><ForwardChart layout="narrow" series={series} verdictAfter={s.verdictAfter} frozenAt={s.frozenAt as string} nextResolution={nextResolution} ci={{ lo: s.ciLo, hi: s.ciHi }} /></div>
          <p className="sr-only">{alt}</p>
          <figcaption className="mt-4 max-w-2xl text-sm leading-relaxed text-muted">
            The line is the mean profit per contract after each resolved pick, in the order they resolved. The shading is an approximate 95% band (mean ± 1.96 standard errors) from the fifth pick on; the interval in the figures above is the log&apos;s own bootstrap. The dashed line is the backtest mean (7-day horizon, threshold 0).
          </figcaption>
        </figure>
      </section>

      <section aria-labelledby="ho-ledger" className="mt-14 border-t border-stroke pt-8">
        <h2 id="ho-ledger" className="display text-xl text-text">Every pick</h2>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed">
          Numbered in the order the rule made them. Entry is the price of the chosen side plus the 1¢ half-spread. Model is the recalibrated probability of that side, and EV the expected profit per contract after costs.
        </p>
        <LedgerList title="Recently closed" rows={resolvedRows} total={resolvedTotal} />
        <LedgerList title="Open" rows={openRows} total={openTotal} />
      </section>

      <footer aria-labelledby="ho-proof" className="mt-14 border-t border-stroke pt-8">
        <p className="label">Data through {dateTimeStamp(data.lastRun)}</p>
        <h2 id="ho-proof" className="display mt-3 text-xl text-text">Check it yourself</h2>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed">
          Every pick is committed to the forward-log branch when it is made, before its market closes, and each run records the hashes of the log files in runs.csv. A pick changed later would show in the history. The backtest row is section 4 of the study&apos;s results at commit {honestOddsLinks.results_md.split('/blob/')[1].slice(0, 7)}.
        </p>
        <ProofLinks />
      </footer>
    </>
  );
}

function Figure({ meta, value, unit, empty, className = '', children }: { meta: string[]; value: string; unit?: string; empty?: boolean; className?: string; children?: React.ReactNode }) {
  return (
    <div className={'ho-figure border-b border-stroke py-8 lg:border-b-0 lg:px-5 lg:py-10 ' + className}>
      <p className="label flex flex-wrap gap-x-3">{meta.map((m, k) => <span key={k}>{(k ? '· ' : '') + m}</span>)}</p>
      <p className={'ho-big mt-4 font-mono ' + (empty ? 'text-muted' : 'text-text')}>
        {value}
        {unit && <span className="ho-unit text-muted">{unit}</span>}
      </p>
      {children}
    </div>
  );
}

/** Thin bar on a fixed scale: the live 95% CI in the accent, the live mean as a tick, the backtest as the "expected" tick. */
function BandBar({ mean, lo, hi }: { mean: number | null; lo: number | null; hi: number | null }) {
  const values = [-0.1, 0.2, BACKTEST.ciLo, BACKTEST.ciHi, ...(lo !== null && hi !== null ? [lo, hi] : []), ...(mean !== null ? [mean] : [])];
  const min = Math.min(...values) - 0.02;
  const max = Math.max(...values) + 0.02;
  const pos = (v: number) => ((v - min) / (max - min)) * 100 + '%';
  return (
    <div className="ho-bar mt-6 max-w-md" aria-hidden="true">
      <div className="relative h-10">
        <span className="ho-bar-label absolute top-0 -translate-x-1/2 whitespace-nowrap" style={{ left: pos(BACKTEST.mean) }}>Backtest {signed(BACKTEST.mean)}</span>
        <span className="ho-bar-track absolute inset-x-0 top-6 h-1.5" />
        {lo !== null && hi !== null && <span className="ho-bar-band absolute top-6 h-1.5" style={{ left: pos(lo), width: 'calc(' + pos(hi) + ' - ' + pos(lo) + ')' }} />}
        {mean !== null && <span className="ho-bar-mean absolute top-[18px] h-4 w-0.5 -translate-x-1/2" style={{ left: pos(mean) }} />}
        <span className="ho-bar-ref absolute top-[18px] h-4 w-px" style={{ left: pos(BACKTEST.mean) }} />
        <span className="ho-bar-zero absolute top-[22px] h-2.5 w-px" style={{ left: pos(0) }} />
      </div>
      <div className="relative h-4">
        <span className="ho-bar-label absolute -translate-x-1/2" style={{ left: pos(0) }}>0</span>
      </div>
    </div>
  );
}

type Row = ForwardLog['ledger'][number];

function LedgerList({ title, rows, total }: { title: string; rows: Row[]; total: number }) {
  if (!total) return null;
  return (
    <div className="ho-ledger mt-8">
      <h3 className="label">{title} · {total}</h3>
      <div aria-hidden="true" className="ho-row ho-head label mt-3">
        <span>#</span><span>Market</span><span>Side</span><span className="text-right">Entry</span><span className="text-right">Model</span><span className="text-right">EV</span><span>Status</span><span className="text-right">P&amp;L</span>
      </div>
      <ol className="ho-list">
        {rows.map((p) => (
          <li key={p.marketId} className="ho-row">
            <span className="ho-idx font-mono text-xs text-muted">{String(p.index).padStart(3, '0')}</span>
            <span className="ho-q min-w-0">
              {p.slug ? (
                <a href={polymarketUrl(p.slug)} className="-my-2 flex min-h-11 items-center py-2 text-sm leading-snug text-text [overflow-wrap:anywhere] hover:text-accent">{p.question}</a>
              ) : (
                <span className="block py-1 text-sm leading-snug text-text [overflow-wrap:anywhere]">{p.question}</span>
              )}
            </span>
            <span className="ho-nums">
              <Cell label="Side">{p.side}</Cell>
              <Cell label="Entry" right>{p.entry.toFixed(3)}</Cell>
              <Cell label="Model" right>{p.modelProb.toFixed(3)}</Cell>
              <Cell label="EV" right>{signed(p.ev)}</Cell>
              <Cell label="Status">{p.state === 'open' ? 'Closes ' + shortDate(p.endDate) : p.state === 'won' ? 'Won' : p.state === 'lost' ? 'Lost' : 'Void'}</Cell>
              <Cell label="P&L" right strong={p.pnl !== null} pending={p.state === 'open'}>{p.pnl === null ? (p.state === 'void' ? 'excluded' : 'pending') : signed(p.pnl)}</Cell>
            </span>
          </li>
        ))}
      </ol>
      {total > rows.length && (
        <p className="mt-3 text-sm text-muted">
          {title === 'Open' ? 'The ' + rows.length + ' closing soonest' : 'The ' + rows.length + ' most recent'} of {total}. <a href={honestOddsLinks.picks} className={link}>All picks are in picks.csv</a>
        </p>
      )}
    </div>
  );
}

/** pending: an open pick's empty P&L, shown in the desktop column only (the phone row already says "Closes …"). */
function Cell({ label, right, strong, pending, children }: { label: string; right?: boolean; strong?: boolean; pending?: boolean; children: React.ReactNode }) {
  return (
    <span className={'ho-cell font-mono text-xs ' + (right ? 'lg:text-right ' : '') + (strong ? 'text-text' : pending ? 'ho-cell-pending text-muted' : 'text-body')}>
      <span className="text-muted lg:sr-only">{label} </span>
      {children}
    </span>
  );
}
