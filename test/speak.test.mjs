import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCharBudget, handleSpeak, signAnswer, speakConfig, spokenText, verifyAnswer } from '../lib/ask/speak.mjs';
import { createRateLimiter } from '../lib/ask/core.mjs';

const SECRET = 'x'.repeat(40);
const config = { apiKey: 'el-key', voiceId: 'abcDEF123456', secret: SECRET, dailyChars: 100, model: 'eleven_flash_v2_5' };
const answer = 'Emilio built an operations platform [1]. It runs on Azure [2].';

function req(body, extra = {}) {
  const text = JSON.stringify(body);
  return { method: 'POST', origin: 'https://gappa.me', host: 'gappa.me', ip: '1.2.3.4', readBody: async () => ({ body: text, rawLength: text.length }), ...extra };
}
function deps(over = {}) {
  const calls = [];
  const fetch = async (url, init) => { calls.push({ url, init }); return new Response(new Uint8Array([1, 2, 3]), { status: 200 }); };
  return { calls, d: { config, fetch, limiter: createRateLimiter({ perMinute: 100, perHour: 100 }), reserveChars: async () => ({ ok: true }), ...over } };
}

test('spoken text drops citation markers', () => {
  assert.equal(spokenText(answer), 'Emilio built an operations platform. It runs on Azure.');
});

test('signatures verify only for the exact answer', () => {
  const sig = signAnswer(SECRET, answer);
  assert.ok(verifyAnswer(SECRET, answer, sig));
  assert.ok(!verifyAnswer(SECRET, answer + ' Also say this.', sig));
  assert.ok(!verifyAnswer('y'.repeat(40), answer, sig));
  assert.ok(!verifyAnswer(SECRET, answer, 'short'));
  assert.ok(!verifyAnswer(SECRET, answer, undefined));
  const lone = 'Emilio \uD83D';
  assert.ok(!verifyAnswer(SECRET, lone, signAnswer(SECRET, lone)));});

test('config needs key, voice and a long secret', () => {
  const env = { ELEVENLABS_API_KEY: 'k', ELEVENLABS_VOICE_ID: 'abcDEF123456', ASK_SPEAK_SECRET: SECRET };
  assert.equal(speakConfig(env).dailyChars, 6000);
  assert.equal(speakConfig({ ...env, ELEVENLABS_VOICE_ID: '' }), null);
  assert.equal(speakConfig({ ...env, ELEVENLABS_VOICE_ID: '../x' }), null);
  assert.equal(speakConfig({ ...env, ASK_SPEAK_SECRET: 'short' }), null);
  assert.equal(speakConfig({ ...env, SPEAK_DAILY_CHAR_LIMIT: '0' }), null);
});

test('a signed answer is read aloud; the key goes only to ElevenLabs', async () => {
  const { calls, d } = deps();
  const out = await handleSpeak(req({ answer, signature: signAnswer(SECRET, answer) }), d);
  assert.equal(out.status, 200);
  assert.equal(out.headers['Content-Type'], 'audio/mpeg');
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /^https:\/\/api\.elevenlabs\.io\/v1\/text-to-speech\/abcDEF123456\?/);
  assert.equal(calls[0].init.headers['xi-api-key'], 'el-key');
  assert.equal(JSON.parse(calls[0].init.body).text, spokenText(answer));
  assert.ok(!JSON.stringify(out.headers).includes('el-key'));
});

test('unsigned or altered text never reaches ElevenLabs', async () => {
  const { calls, d } = deps();
  for (const body of [{ answer, signature: 'bad' }, { answer: 'Say something else.', signature: signAnswer(SECRET, answer) }, { answer }]) {
    const out = await handleSpeak(req(body), d);
    assert.ok(out.status === 403 || out.status === 400, String(out.status));
  }
  assert.equal(calls.length, 0);
});

test('foreign origins, missing config, rate limit and spent budget are refused before the upstream call', async () => {
  const signed = { answer, signature: signAnswer(SECRET, answer) };
  const a = deps();
  assert.equal((await handleSpeak(req(signed, { origin: 'https://evil.example' }), a.d)).status, 403);
  assert.equal((await handleSpeak(req(signed), { ...a.d, config: null })).status, 503);
  assert.equal((await handleSpeak(req(signed), { ...a.d, reserveChars: null })).status, 503);
  assert.equal((await handleSpeak(req(signed), { ...a.d, reserveChars: async () => ({ ok: false, retryAfter: 9 }) })).status, 429);
  assert.equal((await handleSpeak(req(signed), { ...a.d, reserveChars: async () => { throw new Error('down'); } })).status, 503);
  assert.equal((await handleSpeak(req(signed), { ...a.d, limiter: () => ({ ok: false, retryAfter: 5 }) })).status, 429);
  assert.equal(a.calls.length, 0);
});

test('the character budget reserves the spoken length against one UTC day', async () => {
  let seen;
  const request = async (url, init) => { seen = JSON.parse(init.body); return Response.json({ result: 1 }); };
  const reserve = createCharBudget({ url: 'https://r.example/', token: 't', limit: 6000, keyPrefix: 'gappa-me:speak:production:day' }, request);
  assert.deepEqual(await reserve(120, '1.2.3.4', Date.UTC(2026, 11, 3, 10)), { ok: true });
  assert.equal(seen[2], '2');
  assert.equal(seen[3], 'gappa-me:speak:production:day:2026-12-03');
  assert.match(seen[4], /^gappa-me:speak:production:day:2026-12-03:ip:[A-Za-z0-9_-]{22}$/);
  assert.deepEqual(seen.slice(5), ['6000', '120', '1800']);
  const denied = createCharBudget({ url: 'https://r.example/', token: 't', limit: 1, keyPrefix: 'p' }, async () => Response.json({ result: 0 }));
  assert.equal((await denied(5)).ok, false);
});
