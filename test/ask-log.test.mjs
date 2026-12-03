import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanName, createTurnLog, logConfig, readConversations, summarise, turnMeta, turnOutcome } from '../lib/ask/log.mjs';
import { handleAsk, createRateLimiter } from '../lib/ask/core.mjs';

const ID = 'abcdefghijklmnop1234';

test('only /ask requests with a valid conversation id and entry are logged', () => {
  assert.deepEqual(turnMeta({ question: 'q', conversation: ID, entry: 'signature' }), { conversation: ID, entry: 'signature' });
  assert.deepEqual(turnMeta({ conversation: ID, entry: 'qr', name: '  Ana   Lopes ' }), { conversation: ID, entry: 'qr', name: 'Ana Lopes' });
  assert.equal(turnMeta({ question: 'q' }), null);
  assert.equal(turnMeta({ conversation: 'short', entry: 'direct' }), null);
  assert.equal(turnMeta({ conversation: ID + '/../x', entry: 'direct' }), null);
  assert.equal(turnMeta({ conversation: ID, entry: 'homepage' }), null);
});

test('names lose control and bidi characters and are capped', () => {
  assert.equal(cleanName('Eve\u202Eliam\u0000'), 'Eveliam');
  assert.equal(cleanName('x'.repeat(200)).length, 60);
  assert.equal(cleanName('   '), undefined);
  assert.equal(cleanName(42), undefined);
});

test('outcomes follow the Ask response', () => {
  assert.equal(turnOutcome({ status: 200, answerable: true }), 'answer');
  assert.equal(turnOutcome({ status: 200, answerable: false, answer: "I can only answer questions about Emilio's projects, work and studies." }), 'off_topic');
  assert.equal(turnOutcome({ status: 200, answerable: false, answer: 'Nothing in the index matches that question.' }), 'no_match');
  assert.equal(turnOutcome({ status: 429 }), 'rate_limited');
  assert.equal(turnOutcome({ status: 502 }), 'error');
});

test('the log key lives next to the Ask budget, per environment', () => {
  const cfg = logConfig({ url: 'https://r.example/', token: 't', keyPrefix: 'gappa-me:ask:preview:day' });
  assert.equal(cfg.prefix, 'gappa-me:convo:preview');
  assert.equal(logConfig(null), null);
  assert.equal(logConfig(undefined), null);
});

test('a turn is appended with a 90-day expiry in one EVAL', async () => {
  let sent;
  const log = createTurnLog({ url: 'https://r.example/', token: 't', prefix: 'gappa-me:convo:production' }, async (url, init) => { sent = JSON.parse(init.body); return Response.json({ result: [1] }); });
  await log({ conversation: ID, entry: 'signature', name: 'Ana', question: 'What did you build?', answer: 'A platform [1].', status: 200, answerable: true, ip: '1.2.3.4' }, 1_000_000_000_000);
  assert.equal(sent[0], 'EVAL');
  assert.equal(sent[2], '4');
  assert.deepEqual(sent.slice(3, 6), [`gappa-me:convo:production:c:${ID}`, 'gappa-me:convo:production:index', 'gappa-me:convo:production:new:2001-09-09']);
  assert.match(sent[6], /^gappa-me:convo:production:new:2001-09-09:ip:[A-Za-z0-9_-]{22}$/);
  assert.ok(!sent[6].includes('1.2.3.4'));
  assert.deepEqual(JSON.parse(sent[7]), { t: 1_000_000_000_000, q: 'What did you build?', a: 'A platform [1].', o: 'answer', e: 'signature', n: 'Ana' });
  assert.equal(sent[8], String(90 * 86400));
  assert.deepEqual(sent.slice(-3), [ID, '10', '300']);
  // Expiry is set only for the first turn, so a later turn never extends what the first one stored.
  assert.match(sent[1], /if n == 1 then redis\.call\('EXPIRE', KEYS\[1\]/);
  // Only declared keys inside the script; the index scores a conversation by its start.
  assert.doesNotMatch(sent[1], /DEL/);
  assert.match(sent[1], /ZADD', KEYS\[2\], 'NX'/);
});

test('evicted conversations lose their record and summary', async () => {
  const calls = [];
  const log = createTurnLog({ url: 'https://r.example/', token: 't', prefix: 'p' }, async (url, init) => {
    calls.push([url, JSON.parse(init.body)]);
    return calls.length === 1 ? Response.json({ result: [3, 'oldconversation0001', 'bad id!'] }) : Response.json([{ result: 2 }]);
  });
  await log({ conversation: ID, entry: 'direct', question: 'q', status: 200, answerable: true });
  assert.equal(calls[1][0], 'https://r.example/pipeline');
  assert.deepEqual(calls[1][1], [['DEL', 'p:c:oldconversation0001', 'p:summary:oldconversation0001', 'p:email:oldconversation0001']]);
});

test('handleAsk attaches the turn only for /ask requests and never to the response body', async () => {
  const deps = { index: { chunks: [] }, fetch: async () => { throw new Error('no'); }, apiKey: 'k', limiter: createRateLimiter(), reserveGeneration: undefined };
  const base = { method: 'POST', origin: 'https://gappa.me', host: 'gappa.me', ip: '1.1.1.1' };
  const withMeta = await handleAsk({ ...base, body: { question: 'zzqx unknown', conversation: ID, entry: 'qr' }, rawLength: 10 }, deps);
  assert.equal(withMeta.turn.question, 'zzqx unknown');
  assert.equal(withMeta.turn.entry, 'qr');
  assert.ok(!('turn' in withMeta.body));
  const plain = await handleAsk({ ...base, body: { question: 'zzqx unknown' }, rawLength: 10 }, deps);
  assert.equal(plain.turn, undefined);
});

test('reading and summarising conversations', async () => {
  const calls = [];
  const request = async (url, init) => {
    calls.push([url, JSON.parse(init.body)]);
    if (calls.length === 1) return Response.json([{ result: ['c1', 'c2'] }, { result: 250 }]);
    return Response.json([
      { result: [JSON.stringify({ t: 99 * 86_400_000, q: 'What is Footnote?', a: '', o: 'answer', e: 'signature', n: 'Ana' }), 'not json', JSON.stringify({ t: 1, q: 'too old', o: 'answer', e: 'qr' })] },
      { result: JSON.stringify({ t: 99 * 86_400_000, email: 'ana@example.com' }) },
      { result: [JSON.stringify({ t: 98 * 86_400_000, q: 'what is footnote', a: '', o: 'no_match', e: 'qr' })] },
      { result: null },
    ]);
  };
  const convos = await readConversations({ url: 'https://r.example/', token: 't', prefix: 'p' }, { now: 100 * 86_400_000 }, request);
  assert.equal(convos.total, 250);
  assert.equal(calls[0][0], 'https://r.example/pipeline');
  assert.deepEqual(calls[0][1][0].slice(0, 2), ['ZRANGE', 'p:index']);
  assert.equal(convos.length, 2);
  assert.equal(convos[0].turns.length, 1);
  assert.equal(convos[0].email, 'ana@example.com');
  assert.equal(convos[1].email, undefined);
  const s = summarise(convos);
  assert.deepEqual(s.byEntry, { signature: 1, qr: 1, direct: 0 });
  assert.equal(s.named, 1);
  assert.equal(s.top[0].count, 2);
});
