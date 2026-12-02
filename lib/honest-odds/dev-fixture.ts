import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const NAMES = ['day1', 'few', 'many'] as const;

/** Development only (see load.ts): reads test/fixtures/honest-odds/<name>. Fixture markets say "Fixture market … test data only". */
export function readFixture(name: string) {
  if (!(NAMES as readonly string[]).includes(name)) throw new Error(`unknown honest-odds fixture ${name}`);
  const dir = join(process.cwd(), 'test', 'fixtures', 'honest-odds', name);
  const read = (file: string) => readFileSync(join(dir, file), 'utf8');
  return { summary: JSON.parse(read('summary.json')) as unknown, picks: read('picks.csv'), results: read('results.csv'), runs: read('runs.csv') };
}
