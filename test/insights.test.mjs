import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, insightsSecret, sessionCookie, sessionValid, summaries, tokenMatches } from '../lib/insights.mjs';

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
    { id: 'b', turns: [{ q: 'First' }, { q: 'Second' }] },
    { id: 'c', turns: [{ q: 'X' }, { q: 'Y' }] },
  ];
  const seen = [];
  const request = async (url, init) => {
    seen.push(url);
    if (url.endsWith('/pipeline')) {
      const cmds = JSON.parse(init.body);
      if (cmds[0][0] === 'GET') return Response.json([{ result: '2|Cached line' }, { result: null }]);
      return Response.json(cmds.map(() => ({ result: 'OK' })));
    }
    return Response.json({ candidates: [{ content: { parts: [{ text: ' Asked about X and Y ' }] } }] });
  };
  const out = await summaries(convos, { store: { url: 'https://r.example/', token: 't', prefix: 'p' }, apiKey: 'k', reserveGeneration: async () => ({ ok: true }) }, request);
  assert.equal(out.get('a'), 'One question');
  assert.equal(out.get('b'), 'Cached line');
  assert.equal(out.get('c'), 'Asked about X and Y');
  assert.equal(seen.filter((u) => u.includes('generateContent')).length, 1);
});

test('a spent generation budget leaves the first-question fallback', async () => {
  const convos = [{ id: 'b', turns: [{ q: 'First' }, { q: 'Second' }] }];
  const request = async (url) => (url.endsWith('/pipeline') ? Response.json([{ result: null }]) : assert.fail('no model call'));
  const out = await summaries(convos, { store: { url: 'https://r.example/', token: 't', prefix: 'p' }, apiKey: 'k', reserveGeneration: async () => ({ ok: false }) }, request);
  assert.equal(out.get('b'), 'First (+1 more)');
});
