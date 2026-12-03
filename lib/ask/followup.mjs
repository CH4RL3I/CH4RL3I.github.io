// "Leave your email" on gappa.me/ask (Emilio's Q-773 = A, 03.12.2026): the address is stored next to the
// visitor's conversation in Redis (same 90-day expiry, shown on /insights) and Emilio gets a short mail
// through Resend. One address per conversation; a shared daily cap bounds the mails.
import { corsHeaders, originAllowed } from './core.mjs';
import { ipTag } from './iptag.mjs';

export const FOLLOWUP_LIMITS = {
  maxBody: 1024,
  maxEmail: 254,
  perMinute: 3,
  perHour: 10,
  dailyMails: 50,
  mailsPerVisitor: 3,
  storeTimeoutMs: 1500,
  mailTimeoutMs: 8000,
};

const ID = /^[A-Za-z0-9_-]{16,32}$/;
// Deliberately plain: the everyday local-part characters only (no ? & = / or quotes, so a mailto: link built
// from it cannot carry extra recipients or headers), one dotted domain.
const EMAIL = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

export function validEmail(s) {
  return typeof s === 'string' && s.length <= FOLLOWUP_LIMITS.maxEmail && EMAIL.test(s) && /\.[A-Za-z]{2,}$/.test(s);
}

export function followupConfig(env) {
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.FOLLOWUP_FROM?.trim();
  const to = env.FOLLOWUP_TO?.trim();
  if (!apiKey || !from || !to || !validEmail(to)) return null;
  return { apiKey, from, to };
}

// KEYS: 1 conversation list, 2 email key, 3 daily mail counter, 4 this visitor's daily counter.
// ARGV: 1 record, 2 daily cap, 3 per-visitor cap
// Returns 0 no conversation, 2 already left, -1 a daily cap reached, 1 stored (mail due).
const STORE = `
if redis.call('EXISTS', KEYS[1]) == 0 then return 0 end
if redis.call('EXISTS', KEYS[2]) == 1 then return 2 end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 1000 then return 0 end
local mine = redis.call('INCR', KEYS[4])
if mine == 1 then redis.call('EXPIRE', KEYS[4], 172800) end
if mine > tonumber(ARGV[3]) then return -1 end
local sent = redis.call('INCR', KEYS[3])
if sent == 1 then redis.call('EXPIRE', KEYS[3], 172800) end
if sent > tonumber(ARGV[2]) then return -1 end
redis.call('SET', KEYS[2], ARGV[1], 'PX', ttl)
return 1`;

const redis = (store, request) => async (path, body) => {
  const r = await request(`${store.url.replace(/\/$/, '')}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${store.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(FOLLOWUP_LIMITS.storeTimeoutMs),
  });
  if (!r.ok) throw new Error('store unavailable');
  return r.json();
};

// Links in visitor text arrive as plain text, not clickable: https://x -> https[:]//x
const defang = (s) => String(s).replace(/:\/\//g, '[:]//').replace(/\bwww\./gi, 'www[.]');

export function mailText({ email, name, entry, questions }) {
  const lines = [
    `${name ? defang(name) : 'An anonymous visitor'} left an email on gappa.me/ask and would like you to follow up.`,
    '',
    `Email: ${email}`,
    `Came from: ${{ signature: 'your email signature', qr: 'the QR code', direct: 'a direct link' }[entry] ?? 'unknown'}`,
    '',
    'What they asked:',
    ...questions.slice(-10).map((q, i) => `${i + 1}. ${defang(q)}`),
    '',
    'The whole conversation is on https://gappa.me/insights. Reply to this mail to answer them.',
  ];
  return lines.join('\n');
}

/**
 * req: { method, origin, host, ip, readBody }
 * deps: { config, store ({ url, token, prefix } from logConfig), limiter, fetch, now }
 */
export async function handleFollowup(req, deps) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(req.origin, req.host) };
  const reply = (status, body, extra = {}) => ({ status, headers: { ...headers, ...extra }, body });
  if (req.method === 'OPTIONS') return originAllowed(req.origin, req.host) ? { status: 204, headers, body: null } : reply(403, { error: 'origin not allowed' });
  if (req.method !== 'POST') return reply(405, { error: 'POST only' }, { Allow: 'POST, OPTIONS' });
  if (!originAllowed(req.origin, req.host)) return reply(403, { error: 'origin not allowed' });
  if (!deps.config || !deps.store) return reply(503, { error: 'follow-up not configured' });

  const limit = deps.limiter(req.ip || 'unknown');
  if (!limit.ok) return reply(429, { error: 'rate limited' }, { 'Retry-After': String(limit.retryAfter) });

  const { body: raw, rawLength } = await req.readBody();
  if ((rawLength ?? 0) > FOLLOWUP_LIMITS.maxBody) return reply(413, { error: 'request too large' });
  let body;
  try { body = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return reply(400, { error: 'invalid JSON' }); }
  const email = typeof body?.email === 'string' ? body.email.trim() : '';
  if (!validEmail(email)) return reply(400, { error: 'Please enter a valid email address.' });
  if (typeof body.conversation !== 'string' || !ID.test(body.conversation)) return reply(400, { error: 'Ask a question first.' });

  const { prefix } = deps.store;
  const call = redis(deps.store, deps.fetch);
  const now = deps.now?.() ?? Date.now();
  const convKey = `${prefix}:c:${body.conversation}`;
  const day = new Date(now).toISOString().slice(0, 10);
  let state, turns;
  try {
    // Only a conversation that got at least one real answer can ask for a follow-up.
    const { result: rawTurns } = await call('/', ['LRANGE', convKey, '0', '-1']);
    turns = (Array.isArray(rawTurns) ? rawTurns : []).map((r) => { try { return JSON.parse(r); } catch { return null; } }).filter(Boolean);
    if (!turns.some((t) => t.o === 'answer')) return reply(400, { error: 'Ask a question first.' });
    const out = await call('/', ['EVAL', STORE, '4', convKey, `${prefix}:email:${body.conversation}`, `${prefix}:mails:${day}`, `${prefix}:mails:${day}:ip:${ipTag(deps.store.token, req.ip, day)}`,
      JSON.stringify({ t: now, email }), String(FOLLOWUP_LIMITS.dailyMails), String(FOLLOWUP_LIMITS.mailsPerVisitor)]);
    state = out.result;
  } catch {
    return reply(503, { error: 'Could not save that right now. Please try again later.' });
  }
  if (state === 0) return reply(400, { error: 'Ask a question first.' });
  if (state === -1) return reply(429, { error: 'Too many follow-up requests today. Please email Emilio directly.' });
  if (state === 2) return reply(200, { ok: true });
  if (state !== 1) return reply(503, { error: 'Could not save that right now. Please try again later.' });

  // Stored: now tell Emilio. If the mail does not go out, the address is removed again so the visitor's
  // retry sends it (and the visitor is told), instead of a silent success nobody hears about.
  const emailKey = `${prefix}:email:${body.conversation}`;
  let delivered = false;
  try {
    const name = turns.find((t) => typeof t.n === 'string')?.n;
    const entry = turns[0]?.e;
    const r = await deps.fetch('https://api.resend.com/emails', {
      method: 'POST',
      // One notification per conversation, even if a timed-out request is retried.
      headers: { Authorization: `Bearer ${deps.config.apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `gappa-me-followup-${body.conversation}` },
      body: JSON.stringify({
        from: deps.config.from,
        to: [deps.config.to],
        reply_to: email,
        subject: `gappa.me/ask: ${name ? name.slice(0, 60) : 'a visitor'} would like a follow-up`,
        text: mailText({ email, name, entry, questions: turns.map((t) => String(t.q)) }),
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(FOLLOWUP_LIMITS.mailTimeoutMs),
    });
    delivered = r.ok;
    if (!r.ok) console.error('followup: mail not accepted', r.status);
  } catch {
    console.error('followup: mail failed');
  }
  if (delivered) return reply(200, { ok: true });
  await call('/', ['DEL', emailKey]).catch(() => {});
  return reply(503, { error: 'Could not send that right now. Please try again in a few minutes.' });
}
