import { test } from 'node:test';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { createSession, insightsSecret, sameOriginPost, sessionCookie, sessionValid, summaries, tokenMatches } from '../lib/insights.mjs';

const digest = (turns) => createHash('sha256').update(JSON.stringify(turns.map((t) => t.q))).digest('base64url').slice(0, 16);

const SECRET = 's'.repeat(40);

test('a short or missing INSIGHTS_TOKEN disables the page', () => {
  assert.equal(insightsSecret({}), null);
  assert.equal(insightsSecret({ INSIGHTS_TOKEN: 'short' }), null);
  assert.equal(insightsSecret({ INSIGHTS_TOKEN: SECRET }), SECRET);
});

test('the login token must match exactly', () => {
  assert.ok(tokenMatches(SECRET, SECRET));
  assert.ok(!tokenMatches(SECRET, SECRET + 'x'));
  assert.ok(!tokenMatches(SECRET, ''));
  assert.ok(!tokenMatches(SECRET, undefined));
  assert.ok(!tokenMatches(null, SECRET));
});

test('sessions verify, expire, and die when the token rotates', () => {
  const now = Date.UTC(2026, 11, 3);
  const s = createSession(SECRET, now);
  assert.ok(sessionValid(SECRET, s, now + 1000));
  assert.ok(!sessionValid(SECRET, s, now + 31 * 86_400_000));
  assert.ok(!sessionValid('t'.repeat(40), s, now));
  const [exp, sig] = s.split('.');
  assert.ok(!sessionValid(SECRET, `${Number(exp) + 1000}.${sig}`, now));
  assert.ok(!sessionValid(SECRET, `${exp}.${sig}.x`, now));
  assert.ok(!sessionValid(SECRET, undefined, now));
});

test('the cookie is host-only, HttpOnly, Secure and strict', () => {
  const c = sessionCookie('v');
  assert.match(c, /^__Host-gm-insights=v; Path=\/; Max-Age=\d+; HttpOnly; Secure; SameSite=Strict$/);
});

test('single questions need no model call; longer conversations use the cache first', async () => {
  const convos = [
    { id: 'a', turns: [{ q: 'One question' }] },
    { id: 'b', turns: [{ q: 'First', t: Date.now() }, { q: 'Second', t: Date.now() }] },
    { id: 'c', turns: [{ q: 'X', t: Date.now() }, { q: 'Y', t: Date.now() }] },
  ];
  let written;
  const seen = [];
  const request = async (url, init) => {
    seen.push(url);
    if (url.endsWith('/pipeline')) {
      const cmds = JSON.parse(init.body);
      if (cmds[0][0] === 'GET') return Response.json([{ result: `${digest(convos[1].turns)}|Cached line` }, { result: 5_000_000 }, { result: null }, { result: 7_000_000 }]);
      written = cmds;
      return Response.json(cmds.map(() => ({ result: 'OK' })));
    }
    return Response.json({ candidates: [{ content: { parts: [{ text: ' Asked about X and Y ' }] } }] });
  };
  const out = await summaries(convos, { store: { url: 'https://r.example/', token: 't', prefix: 'p' }, apiKey: 'k', reserveGeneration: async () => ({ ok: true }) }, request);
  assert.equal(out.get('a'), 'One question');
  assert.equal(out.get('b'), 'Cached line');
  assert.equal(out.get('c'), 'Asked about X and Y');
  assert.equal(seen.filter((u) => u.includes('generateContent')).length, 1);
  // Cached under the digest of its questions, expiring with the first turn.
  assert.equal(written[0][2], `${digest(convos[2].turns)}|Asked about X and Y`);
  assert.deepEqual(written[0].slice(3), ['PX', '7000000']);
});

test('a stale cache entry (different questions) is not reused', async () => {
  const convos = [{ id: 'b', turns: [{ q: 'First', t: Date.now() }, { q: 'Changed', t: Date.now() }] }];
  let calls = 0;
  const request = async (url) => {
    if (url.endsWith('/pipeline')) return Response.json([{ result: `${digest([{ q: 'First' }, { q: 'Second' }])}|Old line` }, { result: 1_000_000 }]);
    calls += 1;
    return Response.json({ candidates: [{ content: { parts: [{ text: 'New line' }] } }] });
  };
  const out = await summaries(convos, { store: { url: 'https://r.example/', token: 't', prefix: 'p' }, apiKey: 'k' }, request);
  assert.equal(out.get('b'), 'New line');
  assert.equal(calls, 1);
});

test('a cache error means no model calls at all', async () => {
  const convos = [{ id: 'b', turns: [{ q: 'First' }, { q: 'Second' }] }];
  let modelCalls = 0;
  const request = async (url) => { if (url.endsWith('/pipeline')) return Response.json([{ error: 'ERR' }, { result: 1 }]); modelCalls += 1; return Response.json({}); };
  const out = await summaries(convos, { store: { url: 'https://r.example/', token: 't', prefix: 'p' }, apiKey: 'k' }, request);
  assert.equal(out.get('b'), 'First (+1 more)');
  assert.equal(modelCalls, 0);
});

test('login and logout take only exact same-origin posts', () => {
  assert.ok(sameOriginPost('https://gappa.me', 'gappa.me'));
  assert.ok(sameOriginPost('http://localhost:3000', 'localhost:3000'));
  assert.ok(!sameOriginPost('http://localhost:3000', 'gappa.me'));
  assert.ok(!sameOriginPost('http://gappa.me', 'gappa.me'));
  assert.ok(!sameOriginPost('https://evil.example', 'gappa.me'));
  assert.ok(!sameOriginPost(undefined, 'gappa.me'));
  assert.ok(!sameOriginPost('null', 'gappa.me'));
});

test('a spent generation budget leaves the first-question fallback', async () => {
  const convos = [{ id: 'b', turns: [{ q: 'First' }, { q: 'Second' }] }];
  let modelCalls = 0;
  const request = async (url) => { if (url.endsWith('/pipeline')) return Response.json([{ result: null }, { result: 1_000_000 }]); modelCalls += 1; return Response.json({}); };
  const out = await summaries(convos, { store: { url: 'https://r.example/', token: 't', prefix: 'p' }, apiKey: 'k', reserveGeneration: async () => ({ ok: false }) }, request);
  assert.equal(out.get('b'), 'First (+1 more)');
  assert.equal(modelCalls, 0);
});
