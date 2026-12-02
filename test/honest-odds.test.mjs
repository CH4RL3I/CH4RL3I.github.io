import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseCsv, parsePicks, parseResults, parseSummary, deriveForwardLog, runningMean, signed, percent, dateStamp, dateTimeStamp, niceScale, ForwardLogError,
} from '../lib/honest-odds/forward-log.mjs';
import { BACKTEST, polymarketUrl, STUDY_COMMIT, honestOddsLinks } from '../content/honest-odds.ts';

const fixture = (name) => {
  const read = (f) => readFileSync(new URL('./fixtures/honest-odds/' + name + '/' + f, import.meta.url), 'utf8');
  return { summary: JSON.parse(read('summary.json')), picks: read('picks.csv'), results: read('results.csv'), runs: read('runs.csv') };
};

test('CSV parser keeps commas, quotes and newlines inside quoted fields', () => {
  const { header, rows } = parseCsv('a,b,c\r\n1,"x, y","say ""hi"""\n2,"two\nlines",\n');
  assert.deepEqual(header, ['a', 'b', 'c']);
  assert.deepEqual(rows, [{ a: '1', b: 'x, y', c: 'say "hi"' }, { a: '2', b: 'two\nlines', c: '' }]);
});

test('CSV parser rejects malformed input', () => {
  assert.throws(() => parseCsv('a,b\n1,"open'), ForwardLogError);
  assert.throws(() => parseCsv('a,b\n1,2,3\n'), ForwardLogError);
  assert.throws(() => parseCsv('a,b\n1,"x"y\n'), ForwardLogError);
  assert.throws(() => parseCsv('a,b\n', ['a', 'c']), ForwardLogError);
  assert.throws(() => parseCsv(''), ForwardLogError);
});

test('day-1 log (real data of 2 Dec 2026): 13 open picks, nothing resolved, all statistics empty', () => {
  const d = deriveForwardLog(fixture('day1'));
  assert.equal(d.day, 1);
  assert.equal(d.totalPicks, 13);
  assert.equal(d.series.length, 0);
  assert.equal(d.summary.mean, null);
  assert.equal(d.summary.hitRate, null);
  assert.equal(d.summary.verdictAfter, 300);
  assert.ok(d.ledger.every((p) => p.state === 'open' && p.pnl === null));
  assert.equal(new Date(d.nextResolution).toISOString().slice(0, 10), '2026-12-09');
  // Newest first, numbered in pick order.
  assert.deepEqual(d.ledger.map((p) => p.index), [13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
});

test('a question with a comma survives parsing and the entry price follows the rule', () => {
  const picks = parsePicks(fixture('few').picks);
  const p = picks[0];
  assert.match(p.question, /^Fixture market 001, test data only: will "event 1" happen, as scheduled\?$/);
  const sideP = p.side === 'Yes' ? p.price : 1 - p.price;
  assert.ok(Math.abs(p.entry - (sideP + 0.01)) < 1e-12);
});

test('backtest reference matches docs/results.md and the study_reference the log carries', () => {
  const ref = fixture('day1').summary.study_reference;
  assert.equal(ref.n_bets, BACKTEST.nBets);
  assert.equal(ref.mean_pnl, BACKTEST.mean);
  assert.equal(ref.ci_lo, BACKTEST.ciLo);
  assert.equal(ref.ci_hi, BACKTEST.ciHi);
  assert.equal(ref.hit_rate, BACKTEST.hitRate);
  assert.equal(ref.n_test_markets, BACKTEST.nTest);
  assert.match(honestOddsLinks.results_md, new RegExp(STUDY_COMMIT + '/docs/results.md$'));
});

for (const name of ['few', 'many']) {
  test(name + ' fixture: running series agrees with summary.json', () => {
    const files = fixture(name);
    const d = deriveForwardLog(files);
    const t = files.summary.tracks.primary['0.00'];
    assert.equal(d.series.length, t.n_resolved);
    assert.ok(Math.abs(d.series.at(-1).mean - t.mean_pnl) < 1e-6);
    const won = d.ledger.filter((p) => p.state === 'won').length;
    assert.ok(Math.abs(won / t.n_resolved - t.hit_rate) < 1e-9);
    assert.equal(d.ledger.filter((p) => p.state === 'void').length, t.n_void);
  });
}

test('derivation rejects a log whose summary and results disagree', () => {
  const files = fixture('few');
  files.summary = structuredClone(files.summary);
  files.summary.tracks.primary['0.00'].n_resolved += 1;
  assert.throws(() => deriveForwardLog(files), /disagree/);
});

test('derivation rejects a result for a pick that is not in the log', () => {
  const files = fixture('day1');
  files.results += '123,2026-12-09T00:00:00Z,closedTime,1,resolved,0.5,\n';
  assert.throws(() => deriveForwardLog(files), /unknown pick/);
});

test('validation rejects bad fields', () => {
  const header = readFileSync(new URL('./fixtures/honest-odds/day1/picks.csv', import.meta.url), 'utf8').split('\n')[0];
  const row = (over) => {
    const base = { pick_time_utc: '2026-12-02T10:29:57Z', run_time_utc: '2026-12-02T10:29:56Z', market_id: '1', slug: 'a-b', question: 'Q?', category: 'X', end_date: '2026-12-09T00:00:00Z', volume_at_pick: '1', price: '0.5', price_ts: '', yes_bid: '', yes_ask: '', no_bid: '', no_ask: '', last_trade: '', yes_book_ts: '', no_book_ts: '', p_hat: '0.6', side: 'Yes', ev: '0.05', rule_version: '1', ...over };
    return header + '\n' + header.split(',').map((c) => base[c]).join(',') + '\n';
  };
  assert.equal(parsePicks(row({})).length, 1);
  assert.throws(() => parsePicks(row({ side: 'Maybe' })), ForwardLogError);
  assert.throws(() => parsePicks(row({ price: '1.5' })), ForwardLogError);
  assert.throws(() => parsePicks(row({ price: 'NaN' })), ForwardLogError);
  assert.throws(() => parsePicks(row({ market_id: '1; drop' })), ForwardLogError);
  assert.throws(() => parsePicks(row({ end_date: 'soon' })), ForwardLogError);
  assert.equal(parsePicks(row({ slug: 'javascript:alert(1)' }))[0].slug, null);
  assert.throws(() => parseResults('market_id,resolved_time,resolved_time_source,outcome,status,pnl_primary,pnl_at_ask\n1,2026-12-09T00:00:00Z,closedTime,2,resolved,0.1,\n'), ForwardLogError);
  assert.throws(() => parseSummary({ status: 'interim', paper_trading_only: false }), ForwardLogError);
  assert.throws(() => parseSummary({ ...fixture('day1').summary, verdict_after: -1 }), ForwardLogError);
});

test('running mean and band', () => {
  const s = runningMean([1, -1, 1, -1, 1]);
  assert.deepEqual(s.map((p) => p.mean), [1, 0, 1 / 3, 0, 0.2]);
  assert.equal(s[3].lo, null);
  const half = 1.96 * Math.sqrt(1.2 / 5);
  assert.ok(Math.abs(s[4].lo - (0.2 - half)) < 1e-12 && Math.abs(s[4].hi - (0.2 + half)) < 1e-12);
});

test('formatting: true minus, no negative zero, UTC stamps', () => {
  assert.equal(signed(0.0471), '+0.047');
  assert.equal(signed(-0.0759), '\u2212' + '0.076');
  assert.equal(signed(-0.0001), '0.000');
  assert.equal(signed(null), 'n/a');
  assert.equal(percent(0.594, 1), '59.4%');
  assert.equal(dateStamp(Date.parse('2026-12-02T23:59:00Z')), '02 DEC 2026');
  assert.equal(dateTimeStamp(Date.parse('2026-12-02T10:29:56Z')), '02 DEC 2026, 10:29 UTC');
});

test('nice scale holds every value on round ticks', () => {
  const s = niceScale([0, 0.0471, -0.31, 0.12]);
  assert.ok(s.lo <= -0.31 && s.hi >= 0.12 && s.ticks.length <= 6);
  assert.ok(s.ticks.includes(0));
});

test('Polymarket links encode the slug', () => {
  assert.equal(polymarketUrl('a b/c'), 'https://polymarket.com/market/a%20b%2Fc');
});

test('fixture markets are labelled as test data so they cannot pass for real picks', () => {
  for (const name of ['few', 'many']) {
    for (const p of parsePicks(fixture(name).picks)) assert.match(p.question, /^Fixture market \d+, test data only/);
  }
});
