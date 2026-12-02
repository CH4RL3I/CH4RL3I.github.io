// Parse, validate and derive the honest-odds forward-test log (branch forward-log of CH4RL3I/honest-odds).
// Every field is untrusted text from GitHub: shapes are checked here, and the page renders values through React only.

export const PICK_COLS = ['pick_time_utc', 'run_time_utc', 'market_id', 'slug', 'question', 'category', 'end_date', 'volume_at_pick', 'price', 'price_ts', 'yes_bid', 'yes_ask', 'no_bid', 'no_ask', 'last_trade', 'yes_book_ts', 'no_book_ts', 'p_hat', 'side', 'ev', 'rule_version'];
export const RESULT_COLS = ['market_id', 'resolved_time', 'resolved_time_source', 'outcome', 'status', 'pnl_primary', 'pnl_at_ask'];
export const RUN_COLS = ['run_time_utc', 'markets_scanned', 'eligible', 'new_picks', 'newly_resolved', 'newly_void', 'picks_sha256', 'results_sha256', 'seen_sha256', 'rule_sha256'];

/** Half-spread the frozen rule adds to the entry price (forward/rule.json, costs.half_spread). */
export const HALF_SPREAD = 0.01;
const MAX_QUESTION = 300;

export class ForwardLogError extends Error {}

/**
 * RFC 4180 CSV: quoted fields may hold commas, quotes ("") and newlines. Returns header and row objects.
 * @param {string} text
 * @param {readonly string[]} [expected] exact header, in order
 * @returns {{ header: string[], rows: Record<string, string>[] }}
 */
export function parseCsv(text, expected) {
  if (typeof text !== 'string') throw new ForwardLogError('CSV is not text');
  const records = [];
  let field = '';
  let record = [];
  let quoted = false;
  let i = 0;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  while (i < src.length) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 2; continue; }
        quoted = false; i += 1;
        if (i < src.length && src[i] !== ',' && src[i] !== '\n' && src[i] !== '\r') throw new ForwardLogError('CSV: text after a closing quote');
        continue;
      }
      field += ch; i += 1; continue;
    }
    if (ch === '"') {
      if (field !== '') throw new ForwardLogError('CSV: quote inside an unquoted field');
      quoted = true; i += 1; continue;
    }
    if (ch === ',') { record.push(field); field = ''; i += 1; continue; }
    if (ch === '\r' || ch === '\n') {
      record.push(field); records.push(record); record = []; field = '';
      i += ch === '\r' && src[i + 1] === '\n' ? 2 : 1;
      continue;
    }
    field += ch; i += 1;
  }
  if (quoted) throw new ForwardLogError('CSV: unterminated quoted field');
  if (field !== '' || record.length) { record.push(field); records.push(record); }
  const nonEmpty = records.filter((r) => !(r.length === 1 && r[0] === ''));
  if (!nonEmpty.length) throw new ForwardLogError('CSV: no header');
  const [header, ...body] = nonEmpty;
  if (expected && (header.length !== expected.length || header.some((h, k) => h !== expected[k]))) {
    throw new ForwardLogError('CSV: unexpected header ' + JSON.stringify(header).slice(0, 200));
  }
  const rows = body.map((r, n) => {
    if (r.length !== header.length) throw new ForwardLogError('CSV: row ' + (n + 1) + ' has ' + r.length + ' fields, expected ' + header.length);
    return Object.fromEntries(header.map((h, k) => [h, r[k]]));
  });
  return { header, rows };
}

/** @param {string} s */
function isoTime(s, where) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(s)) throw new ForwardLogError(where + ': bad timestamp');
  const t = Date.parse(s);
  if (!Number.isFinite(t)) throw new ForwardLogError(where + ': bad timestamp');
  return t;
}

function num(s, where, lo = -Infinity, hi = Infinity) {
  if (typeof s !== 'string' || !/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s.trim())) throw new ForwardLogError(where + ': not a number');
  const v = Number(s);
  if (!Number.isFinite(v) || v < lo || v > hi) throw new ForwardLogError(where + ': out of range');
  return v;
}

function optNum(s, where, lo, hi) {
  return s === '' ? null : num(s, where, lo, hi);
}

/**
 * @typedef {{ index: number, pickTime: number, marketId: string, slug: string | null, question: string, category: string,
 *   endDate: number, side: 'Yes' | 'No', price: number, entry: number, modelProb: number, ev: number }} Pick
 * @typedef {{ marketId: string, resolvedTime: number, status: 'resolved' | 'void', outcome: 0 | 1 | null, pnl: number | null }} Result
 */

/** @returns {Pick[]} picks in the order they were made, index from 1 */
export function parsePicks(text) {
  const { rows } = parseCsv(text, PICK_COLS);
  const seen = new Set();
  const picks = rows.map((r, n) => {
    const where = 'picks.csv row ' + (n + 1);
    if (!/^\d{1,20}$/.test(r.market_id)) throw new ForwardLogError(where + ': bad market_id');
    if (seen.has(r.market_id)) throw new ForwardLogError(where + ': duplicate market_id');
    seen.add(r.market_id);
    if (r.side !== 'Yes' && r.side !== 'No') throw new ForwardLogError(where + ': bad side');
    const question = r.question.replace(/\s+/g, ' ').trim();
    if (!question || question.length > MAX_QUESTION) throw new ForwardLogError(where + ': bad question');
    const price = num(r.price, where + ' price', 0, 1);
    const pYes = num(r.p_hat, where + ' p_hat', 0, 1);
    const yes = r.side === 'Yes';
    return {
      index: 0,
      pickTime: isoTime(r.pick_time_utc, where + ' pick_time_utc'),
      marketId: r.market_id,
      // A slug that is not a plain Polymarket slug gets no link rather than an odd URL.
      slug: /^[a-z0-9][a-z0-9-]{0,250}$/i.test(r.slug) ? r.slug : null,
      question,
      category: r.category.slice(0, 40),
      endDate: isoTime(r.end_date, where + ' end_date'),
      side: /** @type {'Yes' | 'No'} */ (r.side),
      price,
      // What one contract of the chosen side costs under the rule: side price plus the half-spread (study convention).
      entry: Math.min(0.999, Math.max(0.001, (yes ? price : 1 - price) + HALF_SPREAD)),
      modelProb: yes ? pYes : 1 - pYes,
      ev: num(r.ev, where + ' ev', -1, 1),
    };
  });
  picks.sort((a, b) => a.pickTime - b.pickTime || (a.marketId < b.marketId ? -1 : 1));
  picks.forEach((p, k) => { p.index = k + 1; });
  return picks;
}

/** @returns {Result[]} */
export function parseResults(text) {
  const { rows } = parseCsv(text, RESULT_COLS);
  const seen = new Set();
  return rows.map((r, n) => {
    const where = 'results.csv row ' + (n + 1);
    if (!/^\d{1,20}$/.test(r.market_id)) throw new ForwardLogError(where + ': bad market_id');
    if (seen.has(r.market_id)) throw new ForwardLogError(where + ': duplicate market_id');
    seen.add(r.market_id);
    const resolvedTime = isoTime(r.resolved_time, where + ' resolved_time');
    if (r.status === 'void') return { marketId: r.market_id, resolvedTime, status: 'void', outcome: null, pnl: null };
    if (r.status !== 'resolved') throw new ForwardLogError(where + ': bad status');
    if (r.outcome !== '0' && r.outcome !== '1') throw new ForwardLogError(where + ': bad outcome');
    return { marketId: r.market_id, resolvedTime, status: 'resolved', outcome: r.outcome === '1' ? 1 : 0, pnl: num(r.pnl_primary, where + ' pnl_primary', -1, 1) };
  });
}

/** @returns {number[]} run times, oldest first */
export function parseRuns(text) {
  const { rows } = parseCsv(text, RUN_COLS);
  if (!rows.length) throw new ForwardLogError('runs.csv: no runs');
  return rows.map((r, n) => isoTime(r.run_time_utc, 'runs.csv row ' + (n + 1))).sort((a, b) => a - b);
}

function statOrNull(v, where, lo, hi) {
  if (v === null) return null;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) throw new ForwardLogError(where + ': bad number');
  return v;
}

function count(v, where) {
  if (!Number.isInteger(v) || v < 0) throw new ForwardLogError(where + ': bad count');
  return v;
}

/**
 * The fields of summary.json the page uses: the primary track at threshold 0.
 * @param {unknown} raw parsed JSON
 */
export function parseSummary(raw) {
  if (!raw || typeof raw !== 'object') throw new ForwardLogError('summary.json is not an object');
  const s = /** @type {any} */ (raw);
  if (s.status !== 'interim' && s.status !== 'verdict') throw new ForwardLogError('summary.json: bad status');
  if (s.paper_trading_only !== true) throw new ForwardLogError('summary.json: paper_trading_only is not true');
  const t = s.tracks?.primary?.['0.00'];
  if (!t || typeof t !== 'object') throw new ForwardLogError('summary.json: no primary track at 0.00');
  const out = {
    status: /** @type {'interim' | 'verdict'} */ (s.status),
    verdictAfter: count(s.verdict_after, 'verdict_after'),
    lastRun: isoTime(s.last_run_utc, 'summary.json last_run_utc'),
    frozenAt: typeof s.frozen_at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.frozen_at) ? s.frozen_at : null,
    ruleVersion: count(s.rule_version, 'rule_version'),
    nPicks: count(t.n_picks, 'n_picks'),
    nOpen: count(t.n_open, 'n_open'),
    nResolved: count(t.n_resolved, 'n_resolved'),
    nVoid: count(t.n_void, 'n_void'),
    mean: statOrNull(t.mean_pnl, 'mean_pnl', -1, 1),
    ciLo: statOrNull(t.ci_lo, 'ci_lo', -1, 1),
    ciHi: statOrNull(t.ci_hi, 'ci_hi', -1, 1),
    hitRate: statOrNull(t.hit_rate, 'hit_rate', 0, 1),
  };
  if (out.frozenAt === null) throw new ForwardLogError('summary.json: bad frozen_at');
  if ((out.ciLo === null) !== (out.ciHi === null)) throw new ForwardLogError('summary.json: half a CI');
  return out;
}

const DAY = 86_400_000;

/** Whole UTC days between two instants' dates. */
function dayDiff(a, b) {
  return Math.round((Date.UTC(new Date(b).getUTCFullYear(), new Date(b).getUTCMonth(), new Date(b).getUTCDate()) - Date.UTC(new Date(a).getUTCFullYear(), new Date(a).getUTCMonth(), new Date(a).getUTCDate())) / DAY);
}

/**
 * Running mean P&L per contract over resolved picks, in resolution order, with an approximate
 * 95% band (mean ± 1.96 standard errors) from minBand picks on.
 * @param {number[]} pnl
 */
export function runningMean(pnl, minBand = 5) {
  const out = [];
  let sum = 0;
  let sumSq = 0;
  pnl.forEach((v, k) => {
    const n = k + 1;
    sum += v;
    sumSq += v * v;
    const mean = sum / n;
    let lo = null;
    let hi = null;
    if (n >= minBand) {
      const variance = Math.max(0, (sumSq - n * mean * mean) / (n - 1));
      const half = 1.96 * Math.sqrt(variance / n);
      lo = mean - half;
      hi = mean + half;
    }
    out.push({ n, mean, lo, hi });
  });
  return out;
}

/**
 * Everything the page shows, derived from the four files.
 * @param {{ summary: unknown, picks: string, results: string, runs: string }} files
 */
export function deriveForwardLog(files) {
  const summary = parseSummary(files.summary);
  const picks = parsePicks(files.picks);
  const results = parseResults(files.results);
  const runs = parseRuns(files.runs);
  const byId = new Map(picks.map((p) => [p.marketId, p]));
  for (const r of results) if (!byId.has(r.marketId)) throw new ForwardLogError('results.csv: result for an unknown pick ' + r.marketId);
  const resultById = new Map(results.map((r) => [r.marketId, r]));

  // Threshold 0 is the primary track: every pick with ev > 0 (the rule only picks those).
  const counted = picks.filter((p) => p.ev > 0);
  const resolved = counted
    .map((p) => ({ p, r: resultById.get(p.marketId) }))
    .filter(({ r }) => r && r.status === 'resolved' && r.pnl !== null)
    .sort((a, b) => /** @type {Result} */ (a.r).resolvedTime - /** @type {Result} */ (b.r).resolvedTime || (a.p.marketId < b.p.marketId ? -1 : 1));
  const series = runningMean(resolved.map(({ r }) => /** @type {number} */ (/** @type {Result} */ (r).pnl)));
  if (series.length !== summary.nResolved) throw new ForwardLogError('summary.json and results.csv disagree on resolved picks (' + summary.nResolved + ' vs ' + series.length + ')');

  const open = picks.filter((p) => !resultById.has(p.marketId));
  const firstRun = runs[0];
  const lastRun = Math.max(runs[runs.length - 1], summary.lastRun);
  const ledger = [...picks].reverse().map((p) => {
    const r = resultById.get(p.marketId);
    /** @type {'open' | 'won' | 'lost' | 'void'} */
    let state = 'open';
    if (r?.status === 'void') state = 'void';
    else if (r?.status === 'resolved') state = /** @type {number} */ (r.pnl) > 0 ? 'won' : 'lost';
    return { ...p, state, pnl: r?.pnl ?? null, resolvedTime: r?.resolvedTime ?? null };
  });

  return {
    summary,
    day: dayDiff(firstRun, lastRun) + 1,
    firstRun,
    lastRun,
    nextResolution: open.length ? Math.min(...open.map((p) => p.endDate)) : null,
    series,
    ledger,
    totalPicks: picks.length,
  };
}

// ---------------------------------------------------------------- formatting (UTC, fixed, no locale)

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MINUS = '−';

/** +0.047 / −0.076 with a true minus sign; null gives "n/a". */
export function signed(v, digits = 3) {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'n/a';
  const s = Math.abs(v).toFixed(digits);
  if (Number(s) === 0) return (0).toFixed(digits);
  return (v < 0 ? MINUS : '+') + s;
}

/** 0.594 → "59.4%" (digits 1) or "59%" (digits 0). */
export function percent(v, digits = 0) {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'n/a';
  return (v * 100).toFixed(digits) + '%';
}

/** "2 Dec 2026" */
export function dateText(t) {
  const d = new Date(t);
  return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
}

/** "02 DEC 2026" for mono stamps. */
export function dateStamp(t) {
  const d = new Date(t);
  return String(d.getUTCDate()).padStart(2, '0') + ' ' + MONTHS[d.getUTCMonth()].toUpperCase() + ' ' + d.getUTCFullYear();
}

/** "02 DEC 2026, 10:29 UTC" */
export function dateTimeStamp(t) {
  const d = new Date(t);
  return dateStamp(t) + ', ' + String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') + ' UTC';
}

/** "9 Dec" */
export function shortDate(t) {
  const d = new Date(t);
  return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()];
}

/**
 * A y-axis domain and ticks that hold every value, with at most maxTicks ticks on round steps.
 * @param {number[]} values
 */
export function niceScale(values, maxTicks = 6, minSpan = 0.2) {
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  if (hi - lo < minSpan) {
    const mid = (hi + lo) / 2;
    lo = mid - minSpan / 2;
    hi = mid + minSpan / 2;
  }
  const steps = [0.01, 0.02, 0.025, 0.05, 0.1, 0.2, 0.25, 0.5, 1];
  let step = steps[steps.length - 1];
  for (const s of steps) {
    if (Math.ceil(hi / s - 1e-9) - Math.floor(lo / s + 1e-9) + 1 <= maxTicks) { step = s; break; }
  }
  const t0 = Math.floor(lo / step + 1e-9) * step;
  const t1 = Math.ceil(hi / step - 1e-9) * step;
  const ticks = [];
  for (let k = 0; t0 + k * step <= t1 + 1e-9; k++) ticks.push(Number((t0 + k * step).toFixed(6)));
  return { lo: t0, hi: t1, ticks, step };
}
