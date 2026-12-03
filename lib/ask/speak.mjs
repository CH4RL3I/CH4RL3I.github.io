// Framework-free core of POST /api/speak: reads an Ask answer aloud in Emilio's cloned voice (ElevenLabs).
// Only text the Ask endpoint itself produced can be spoken: /api/ask signs each answer with an HMAC and
// this endpoint refuses anything without a valid signature, so nobody can make the voice say other words.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { corsHeaders, LIMITS as ASK_LIMITS, originAllowed } from './core.mjs';
import { ipTag } from './iptag.mjs';

export const SPEAK_LIMITS = {
  maxText: ASK_LIMITS.maxAnswer, // an Ask answer is never longer
  maxBody: 8192, // 900 UTF-16 units of non-Latin text plus JSON escaping still fit
  timeoutMs: 12_000,
  ratePerMinute: 4,
  ratePerHour: 20,
};

export const DEFAULT_SPEAK_DAILY_CHARS = 6000;
// One visitor can use at most this share of the day, so replaying one answer cannot switch the voice off for everyone.
export const SPEAK_CHARS_PER_VISITOR = 1800;
export const DEFAULT_TTS_MODEL = 'eleven_flash_v2_5';
const ELEVEN_BASE = 'https://api.elevenlabs.io/v1/text-to-speech';
const STORE_TIMEOUT_MS = 1500;
const DAY_MS = 86_400_000;

/** The words that are spoken: the answer without its [n] citation markers. */
export function spokenText(answer) {
  return String(answer).replace(/\s*\[\d{1,2}\]/g, '').replace(/\s+/g, ' ').trim();
}

export function signAnswer(secret, answer) {
  // Callers sign only well-formed text (shapeAnswer output after toWellFormed), so bytes and string agree.
  return createHmac('sha256', secret).update('gappa-me:speak:v1\n').update(String(answer)).digest('base64url');
}

export function verifyAnswer(secret, answer, signature) {
  if (typeof signature !== 'string' || signature.length > 64) return false;
  // A lone surrogate would be signed as U+FFFD but sent upstream as written: refuse it outright.
  if (typeof answer !== 'string' || !answer.isWellFormed()) return false;
  const want = Buffer.from(signAnswer(secret, answer));
  const got = Buffer.from(signature);
  return want.length === got.length && timingSafeEqual(want, got);
}

/** Speech settings from the environment; null when any part is missing, so the Listen button stays hidden. */
export function speakConfig(env) {
  const apiKey = env.ELEVENLABS_API_KEY?.trim();
  const voiceId = env.ELEVENLABS_VOICE_ID?.trim();
  const secret = env.ASK_SPEAK_SECRET?.trim();
  if (!apiKey || !voiceId || !secret || secret.length < 32 || !/^[A-Za-z0-9]{8,40}$/.test(voiceId)) return null;
  const dailyChars = Number(env.SPEAK_DAILY_CHAR_LIMIT?.trim() || DEFAULT_SPEAK_DAILY_CHARS);
  if (!Number.isSafeInteger(dailyChars) || dailyChars < 1) return null;
  const model = env.ELEVENLABS_MODEL?.trim() || DEFAULT_TTS_MODEL;
  return { apiKey, voiceId, secret, dailyChars, model };
}

// Reserve n characters of the day's speech budget, overall (KEYS[1]) and for this visitor (KEYS[2]), in one
// atomic step; a denial leaves both counts unchanged.
const RESERVE_CHARS = `
local count = tonumber(redis.call('GET', KEYS[1]) or '0')
local mine = tonumber(redis.call('GET', KEYS[2]) or '0')
local n = tonumber(ARGV[2])
if count + n > tonumber(ARGV[1]) or mine + n > tonumber(ARGV[3]) then return 0 end
redis.call('INCRBY', KEYS[1], n)
redis.call('INCRBY', KEYS[2], n)
redis.call('EXPIRE', KEYS[1], 172800)
redis.call('EXPIRE', KEYS[2], 172800)
return 1`;

export function createCharBudget({ url, token, limit, keyPrefix, perVisitor = SPEAK_CHARS_PER_VISITOR }, request = fetch) {
  return async function reserve(chars, ip, now = Date.now()) {
    const day = new Date(now).toISOString().slice(0, 10);
    const response = await request(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(['EVAL', RESERVE_CHARS, '2', `${keyPrefix}:${day}`, `${keyPrefix}:${day}:ip:${ipTag(token, ip, day)}`, String(limit), String(chars), String(perVisitor)]),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(STORE_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error('speech budget unavailable');
    const { result } = await response.json();
    if (result === 1) return { ok: true };
    if (result === 0) return { ok: false, retryAfter: Math.ceil((DAY_MS - (now % DAY_MS)) / 1000) };
    throw new Error('unexpected speech budget response');
  };
}

/**
 * req: { method, origin, host, ip, readBody(): Promise<{ body, rawLength }> }
 * deps: { config (speakConfig result or null), fetch, limiter, reserveChars (null = no store: refuse) }
 * returns { status, headers, body } where body is JSON-able or an ArrayBuffer of audio/mpeg.
 */
export async function handleSpeak(req, deps) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(req.origin, req.host) };
  const reply = (status, body, extra = {}) => ({ status, headers: { ...headers, ...extra }, body });
  const allowed = originAllowed(req.origin, req.host);

  if (req.method === 'OPTIONS') return allowed ? { status: 204, headers, body: null } : reply(403, { error: 'origin not allowed' });
  if (req.method !== 'POST') return reply(405, { error: 'POST only' }, { Allow: 'POST, OPTIONS' });
  if (!allowed) return reply(403, { error: 'origin not allowed' });
  if (!deps.config) return reply(503, { error: 'speech not configured' });

  const limit = deps.limiter(req.ip || 'unknown');
  if (!limit.ok) return reply(429, { error: 'rate limited' }, { 'Retry-After': String(limit.retryAfter) });

  const { body: raw, rawLength } = await req.readBody();
  if ((rawLength ?? 0) > SPEAK_LIMITS.maxBody) return reply(413, { error: 'request too large' });
  let body;
  try { body = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return reply(400, { error: 'invalid JSON' }); }
  if (!body || typeof body !== 'object' || typeof body.answer !== 'string' || typeof body.signature !== 'string') {
    return reply(400, { error: 'answer and signature are required' });
  }
  if (body.answer.length > SPEAK_LIMITS.maxText) return reply(400, { error: 'answer too long' });
  if (!verifyAnswer(deps.config.secret, body.answer, body.signature)) return reply(403, { error: 'not an Ask answer' });

  const text = spokenText(body.answer);
  if (!text) return reply(400, { error: 'nothing to read' });

  if (!deps.reserveChars) return reply(503, { error: 'speech budget not configured' });
  try {
    const reservation = await deps.reserveChars(text.length, req.ip);
    if (!reservation.ok) return reply(429, { error: 'daily speech limit reached' }, { 'Retry-After': String(reservation.retryAfter) });
  } catch {
    return reply(503, { error: 'speech budget unavailable' });
  }

  const { apiKey, voiceId, model } = deps.config;
  try {
    const r = await deps.fetch(`${ELEVEN_BASE}/${encodeURIComponent(voiceId)}?output_format=mp3_44100_64`, {
      method: 'POST',
      headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: model }),
      redirect: 'error',
      signal: AbortSignal.timeout(SPEAK_LIMITS.timeoutMs),
    });
    if (!r.ok) return reply(502, { error: 'upstream error' });
    const audio = await r.arrayBuffer();
    return {
      status: 200,
      headers: { ...corsHeaders(req.origin, req.host), 'Content-Type': 'audio/mpeg', 'Content-Length': String(audio.byteLength) },
      body: audio,
    };
  } catch (e) {
    return e && (e.name === 'TimeoutError' || e.name === 'AbortError') ? reply(504, { error: 'upstream timeout' }) : reply(502, { error: 'upstream failure' });
  }
}
