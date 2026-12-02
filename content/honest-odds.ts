// Fixed facts for /work/honest-odds. Live numbers come from the forward-log branch (lib/honest-odds/load.ts), never from here.
export const HONEST_ODDS_PATH = '/work/honest-odds';

const repo = 'https://github.com/CH4RL3I/honest-odds';
/** Commit of main whose docs/results.md and forward/rule.json the backtest reference below was checked against. */
export const STUDY_COMMIT = 'c8538d51f863b59bde4b5ad760f32e162e2bdc6c';

export const FORWARD_LOG_RAW = 'https://raw.githubusercontent.com/CH4RL3I/honest-odds/forward-log';
export const FORWARD_FILES = ['summary.json', 'picks.csv', 'results.csv', 'runs.csv'] as const;

export const honestOddsLinks = {
  repo,
  branch: `${repo}/tree/forward-log`,
  picks: `${repo}/blob/forward-log/picks.csv`,
  results: `${repo}/blob/forward-log/results.csv`,
  runs: `${repo}/blob/forward-log/runs.csv`,
  commits: `${repo}/commits/forward-log`,
  rule: `${repo}/blob/main/forward/rule.json`,
  results_md: `${repo}/blob/${STUDY_COMMIT}/docs/results.md`,
} as const;

export function polymarketUrl(slug: string) {
  return `https://polymarket.com/market/${encodeURIComponent(slug)}`;
}

/** docs/results.md section 4, 7-day horizon, 1c spread + 2% fee, threshold 0.00 (same row as study_reference in rule.json). */
export const BACKTEST = {
  nTest: 1117,
  nBets: 283,
  hitRate: 0.594,
  mean: 0.0471,
  ciLo: -0.0015,
  ciHi: 0.0988,
} as const;
