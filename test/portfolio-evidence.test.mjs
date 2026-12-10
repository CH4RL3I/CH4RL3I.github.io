import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { search } from '../lib/bm25.mjs';
import { CASE_STUDIES, DRAFT_CASE_STUDIES } from '../content/case-studies.ts';
import { SITE_ORIGIN, ANALYTICS_HOSTS } from '../public/site-config.js';

const index = JSON.parse(readFileSync(new URL('../data/index.json', import.meta.url), 'utf8'));
const report = 'https://github.com/CH4RL3I/footnote/blob/152acdd200898a39196d7711dc8f8cc3b4bdbe81/docs/evaluation-2026-10-31/README.md';

test('Ask retrieves current Footnote results with their development-data qualification', () => {
  const hits = search(index, 'Footnote accuracy development evaluation 31 October 2026', 5);
  assert.ok(hits.some(({ chunk }) => /38 (?:of |\/)64/.test(chunk.text) && /63 (?:of |\/)64/.test(chunk.text) && /development/i.test(chunk.text)));
  const footnote = index.chunks.filter((chunk) => chunk.repo === 'footnote');
  assert.ok(footnote.length > 0);
  for (const chunk of footnote) {
    assert.equal(chunk.url, report);
    assert.doesNotMatch(chunk.text, /56(?:\.25)?\s*%|92(?:\.19)?\s*%/);
  }
});

function assertStudyCitations(study, { chunks }) {
  const base = `${SITE_ORIGIN}/work/${study.slug}`;
  const citations = chunks.filter((chunk) => chunk.id.startsWith(`gappa.me#case-${study.slug}-`));
  assert.ok(citations.some((chunk) => chunk.url === `${base}#contribution`));
  assert.ok(citations.some((chunk) => chunk.url === `${base}#outcomes`));
  if (study.demo) {
    assert.ok(citations.some((chunk) => chunk.url === `${base}#demo` && /fictional|simulates/i.test(chunk.text)));
  } else {
    assert.ok(citations.some((chunk) => chunk.url === `${base}#evidence`));
    assert.ok(citations.every((chunk) => chunk.url !== `${base}#demo`));
  }
  for (const chunk of citations) assert.doesNotMatch(chunk.text, /€|EUR|Northstar|Maya Chen/);
}

test('case-study citations expose actual contributions and outcomes without indexing mock financial values', () => {
  for (const study of CASE_STUDIES) assertStudyCitations(study, index);
});

test('the offline index cites evidence when a study without a walkthrough is published', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'portfolio-evidence-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of ['content', 'data', 'lib', 'package.json', 'public/site-config.js']) {
    cpSync(new URL(`../${path}`, import.meta.url), join(dir, path), { recursive: true });
  }
  const slug = 'honest-odds-study';
  const study = [...CASE_STUDIES, ...DRAFT_CASE_STUDIES].find((item) => item.slug === slug);
  assert.ok(study && !study.demo);
  const script = readFileSync(new URL('../scripts/build-index.mjs', import.meta.url), 'utf8');
  const publishedImport = "import { CASE_STUDIES } from '../content/case-studies.ts';";
  assert.ok(script.includes(publishedImport));
  const scriptWithDraft = script.replace(publishedImport,
    "import { CASE_STUDIES as published, DRAFT_CASE_STUDIES } from '../content/case-studies.ts';\n"
    + `const CASE_STUDIES = [...published, ...DRAFT_CASE_STUDIES.filter((study) => study.slug === ${JSON.stringify(slug)})];`);
  mkdirSync(join(dir, 'scripts'));
  writeFileSync(join(dir, 'scripts/build-index.mjs'), scriptWithDraft);
  execFileSync(process.execPath, ['scripts/build-index.mjs', '--offline'], { cwd: dir });
  const rebuilt = JSON.parse(readFileSync(join(dir, 'data/index.json'), 'utf8'));
  assertStudyCitations(study, rebuilt);
  for (const published of CASE_STUDIES) assertStudyCitations(published, rebuilt);
});

test('the public CV is downloadable and internship availability is retrievable', () => {
  assert.equal(readFileSync(new URL('../public/emilio-gappa-cv.pdf', import.meta.url)).subarray(0, 5).toString(), '%PDF-');
  const cv = index.chunks.find((chunk) => chunk.id === 'gappa.me#public-cv');
  assert.ok(cv && cv.url === `${SITE_ORIGIN}/emilio-gappa-cv.pdf`);
  assert.match(cv.text, /January 2027/);
  assert.match(cv.text, /Applied AI/);
  assert.ok(ANALYTICS_HOSTS.includes(new URL(SITE_ORIGIN).hostname));
  assert.ok(ANALYTICS_HOSTS.includes('gappa-me.vercel.app'));
  assert.ok(!ANALYTICS_HOSTS.includes('localhost'));
});
