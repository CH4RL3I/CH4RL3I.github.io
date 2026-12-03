import { test } from 'node:test';
import assert from 'node:assert/strict';
import { followupConfig, handleFollowup, mailText, validEmail } from '../lib/ask/followup.mjs';
import { createRateLimiter } from '../lib/ask/core.mjs';

const ID = 'abcdefghijklmnop1234';
const config = { apiKey: 're_key', from: 'gappa.me Ask <ask@chops.codes>', to: 'owner@example.com' };
const store = { url: 'https://r.example/', token: 't', prefix: 'p' };
const req = (body, extra = {}) => {
  const text = JSON.stringify(body);
  return { method: 'POST', origin: 'https://gappa.me', host: 'gappa.me', ip: '1.1.1.1', readBody: async () => ({ body: text, rawLength: text.length }), ...extra };
};
function fake(state) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), headers: init.headers });
    if (url === 'https://api.resend.com/emails') return Response.json({ id: 'm1' });
    const b = JSON.parse(init.body);
    if (b[0] === 'EVAL') return Response.json({ result: state });
    return Response.json({ result: [JSON.stringify({ q: 'What is Footnote? see https://evil.example', e: 'signature', n: 'Ana', o: 'answer' })] });
  };
  return { calls, deps: { config, store, fetch, limiter: createRateLimiter({ perMinute: 100, perHour: 100 }) } };
}

test('email validation is strict and single-line', () => {
  assert.ok(validEmail('ana.lopes+jobs@example.co.uk'));
  for (const bad of ['x?cc=evil@example.com', 'a&b@example.com', 'a/b@example.com', '', 'ana', 'ana@localhost', 'a b@example.com', 'ana@example.com\nBcc: x@y.z', '<ana@example.com>', 'x'.repeat(250) + '@example.com']) {
    assert.ok(!validEmail(bad), bad);
  }
});

test('config needs key, sender and a valid recipient', () => {
  assert.ok(followupConfig({ RESEND_API_KEY: 'k', FOLLOWUP_FROM: 'A <a@chops.codes>', FOLLOWUP_TO: 'o@example.com' }));
  assert.equal(followupConfig({ RESEND_API_KEY: 'k', FOLLOWUP_FROM: 'a@chops.codes' }), null);
});

test('a stored address sends one mail to Emilio with the visitor as reply-to', async () => {
  const { calls, deps } = fake(1);
  const out = await handleFollowup(req({ email: 'ana@example.com', conversation: ID }), deps);
  assert.equal(out.status, 200);
  const mail = calls.find((c) => c.url === 'https://api.resend.com/emails');
  assert.deepEqual(mail.body.to, ['owner@example.com']);
  assert.equal(mail.body.reply_to, 'ana@example.com');
  assert.match(mail.body.text, /What is Footnote\?/);
  assert.match(mail.body.text, /https\[:\]\/\/evil\.example/);
  assert.ok(!mail.body.text.includes('https://evil'));
  assert.equal(mail.headers['Idempotency-Key'], `gappa-me-followup-${ID}`);
  assert.match(mail.body.subject, /Ana/);
  assert.equal(mail.headers.Authorization, 'Bearer re_key');
  assert.ok(!JSON.stringify(out).includes('re_key'));
});

test('a mail Resend refuses is reported and the address removed so a retry can send it', async () => {
  const calls = [];
  const fetch = async (url, init) => {
    const b = JSON.parse(init.body);
    calls.push(b);
    if (url === 'https://api.resend.com/emails') return new Response('{}', { status: 503 });
    if (b[0] === 'EVAL') return Response.json({ result: 1 });
    if (b[0] === 'LRANGE') return Response.json({ result: [JSON.stringify({ q: 'Q', o: 'answer', e: 'direct' })] });
    return Response.json({ result: 1 });
  };
  const out = await handleFollowup(req({ email: 'ana@example.com', conversation: ID }), { config, store, fetch, limiter: () => ({ ok: true }) });
  assert.equal(out.status, 503);
  assert.deepEqual(calls.at(-1), ['DEL', `p:email:${ID}`]);
});

test('repeat, unknown conversation and the daily cap send no mail', async () => {
  for (const [state, status] of [[2, 200], [0, 400], [-1, 429]]) {
    const { calls, deps } = fake(state);
    const out = await handleFollowup(req({ email: 'ana@example.com', conversation: ID }), deps);
    assert.equal(out.status, status);
    assert.ok(!calls.some((c) => c.url.includes('resend')), String(state));
  }
});

test('a conversation without a real answer cannot ask for a follow-up', async () => {
  let evals = 0;
  const fetch = async (url, init) => {
    const b = JSON.parse(init.body);
    if (b[0] === 'EVAL') { evals += 1; return Response.json({ result: 1 }); }
    return Response.json({ result: [JSON.stringify({ q: 'zzz', o: 'no_match', e: 'direct' })] });
  };
  const out = await handleFollowup(req({ email: 'ana@example.com', conversation: ID }), { config, store, fetch, limiter: () => ({ ok: true }) });
  assert.equal(out.status, 400);
  assert.equal(evals, 0);
});

test('bad input, foreign origin and missing config are refused before any store call', async () => {
  const { calls, deps } = fake(1);
  assert.equal((await handleFollowup(req({ email: 'nope', conversation: ID }), deps)).status, 400);
  assert.equal((await handleFollowup(req({ email: 'ana@example.com', conversation: 'x' }), deps)).status, 400);
  assert.equal((await handleFollowup(req({ email: 'ana@example.com', conversation: ID }, { origin: 'https://evil.example' }), deps)).status, 403);
  assert.equal((await handleFollowup(req({ email: 'ana@example.com', conversation: ID }), { ...deps, config: null })).status, 503);
  assert.equal((await handleFollowup(req({ email: 'ana@example.com', conversation: ID }), { ...deps, limiter: () => ({ ok: false, retryAfter: 3 }) })).status, 429);
  assert.equal(calls.length, 0);
});

test('mail text lists the questions and where the visitor came from', () => {
  const t = mailText({ email: 'a@example.com', name: undefined, entry: 'qr', questions: ['One?', 'Two?'] });
  assert.match(t, /^An anonymous visitor/);
  assert.match(t, /the QR code/);
  assert.match(t, /1\. One\?\n2\. Two\?/);
  assert.match(mailText({ email: 'a@example.com', entry: 'direct', questions: ['see www.evil.example'] }), /www\[\.\]evil/);
});
