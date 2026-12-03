// Conversation log for the private insights page (Emilio's Q-771 = A, 03.12.2026): what visitors ask on
// gappa.me/ask is kept in the site's Upstash Redis for 90 days. Only requests from the /ask page carry a
// conversation id and an entry point; the homepage Ask and the terminal are never logged.

import { ipTag } from './iptag.mjs';

export const LOG_LIMITS = {
  retentionDays: 90,
  maxTurns: 40,           // per conversation; older turns are dropped first
  maxConversations: 5000, // in the index; the oldest fall out first, with their records
  maxNewPerDay: 300,      // new conversations per UTC day across all instances; more are not logged
  maxNewPerVisitor: 10,   // new conversations per network address and UTC day
  maxName: 60,
  maxAnswer: 900,
  storeTimeoutMs: 1500,
};

const ENTRIES = new Set(['signature', 'qr', 'direct']);
const ID = /^[A-Za-z0-9_-]{16,32}$/;
// Control characters, bidi overrides and zero-width marks have no place in a name shown to Emilio.
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;

export function cleanName(name) {
  if (typeof name !== 'string') return undefined;
  const s = name.replace(INVISIBLE, '').replace(/\s+/g, ' ').trim().slice(0, LOG_LIMITS.maxName).toWellFormed().trim();
  return s || undefined;
}

/** The logging fields of an Ask request body, or null when the request is not from the /ask page. */
export function turnMeta(body) {
  if (!body || typeof body !== 'object') return null;
  const { conversation, entry } = body;
  if (typeof conversation !== 'string' || !ID.test(conversation) || !ENTRIES.has(entry)) return null;
  const name = cleanName(body.name);
  return name ? { conversation, entry, name } : { conversation, entry };
}

/** What happened to a question, from the Ask response. */
export function turnOutcome({ status, answerable, answer }) {
  if (status === 429) return 'rate_limited';
  if (status !== 200) return 'error';
  if (answerable) return 'answer';
  return typeof answer === 'string' && answer.startsWith('I can only answer') ? 'off_topic' : 'no_match';
}

export function logConfig(store) {
  if (!store) return null;
  return { url: store.url, token: store.token, prefix: store.keyPrefix.replace(/:ask:([^:]+):day$/, ':convo:$1') };
}

// Append one turn and keep everything within its caps, atomically. The conversation's expiry is set once,
// when its first turn is written, so nothing a visitor typed outlives 90 days from the start of that
// conversation (a later turn does not extend it). A new conversation beyond the daily quota is not logged.
// Evicted conversation ids are returned; the caller deletes their records (declared keys only in here, so
// the script also runs under Upstash strict key locking). The index scores a conversation by its start, the
// same moment its record's expiry counts from.
// KEYS: 1 conversation list, 2 index, 3 daily new-conversation counter, 4 this visitor's daily counter
// ARGV: 1 record, 2 ttl s, 3 now ms, 4 cutoff ms, 5 max turns, 6 max conversations, 7 id, 8 max per visitor, 9 max new per day
const APPEND = `
if redis.call('EXISTS', KEYS[1]) == 0 then
  local mine = redis.call('INCR', KEYS[4])
  if mine == 1 then redis.call('EXPIRE', KEYS[4], 172800) end
  if mine > tonumber(ARGV[8]) then return {-1} end
  local fresh = redis.call('INCR', KEYS[3])
  if fresh == 1 then redis.call('EXPIRE', KEYS[3], 172800) end
  if fresh > tonumber(ARGV[9]) then return {-1} end
end
local n = redis.call('RPUSH', KEYS[1], ARGV[1])
if n == 1 then redis.call('EXPIRE', KEYS[1], tonumber(ARGV[2])) end
if n > tonumber(ARGV[5]) then redis.call('LTRIM', KEYS[1], -tonumber(ARGV[5]), -1) end
redis.call('ZADD', KEYS[2], 'NX', tonumber(ARGV[3]), ARGV[7])
redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', '(' .. ARGV[4])
local size = redis.call('ZCARD', KEYS[2])
local over = size - tonumber(ARGV[6])
local evicted = {}
if over > 0 then
  evicted = redis.call('ZRANGE', KEYS[2], 0, over - 1)
  redis.call('ZREMRANGEBYRANK', KEYS[2], 0, over - 1)
end
redis.call('EXPIRE', KEYS[2], tonumber(ARGV[2]))
local out = {n}
for _, id in ipairs(evicted) do table.insert(out, id) end
return out`;

export function createTurnLog({ url, token, prefix }, request = fetch) {
  const ttl = LOG_LIMITS.retentionDays * 86_400;
  return async function logTurn(turn, now = Date.now()) {
    const day = new Date(now).toISOString().slice(0, 10);
    const record = {
      t: now,
      q: turn.question,
      a: typeof turn.answer === 'string' ? turn.answer.slice(0, LOG_LIMITS.maxAnswer) : '',
      o: turnOutcome(turn),
      e: turn.entry,
      ...(turn.name ? { n: turn.name } : {}),
    };
    const response = await request(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify([
        'EVAL', APPEND, '4', `${prefix}:c:${turn.conversation}`, `${prefix}:index`, `${prefix}:new:${day}`, `${prefix}:new:${day}:ip:${ipTag(token, turn.ip, day)}`,
        JSON.stringify(record), String(ttl), String(now), String(now - ttl * 1000),
        String(LOG_LIMITS.maxTurns), String(LOG_LIMITS.maxConversations), turn.conversation, String(LOG_LIMITS.maxNewPerVisitor), String(LOG_LIMITS.maxNewPerDay),
      ]),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(LOG_LIMITS.storeTimeoutMs),
    });
    if (!response.ok) throw new Error('conversation log unavailable');
    const { result } = await response.json();
    const evicted = Array.isArray(result) ? result.slice(1).filter((id) => typeof id === 'string' && ID.test(id)) : [];
    if (!evicted.length) return;
    const del = await request(`${url.replace(/\/$/, '')}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(evicted.map((id) => ['DEL', `${prefix}:c:${id}`, `${prefix}:summary:${id}`, `${prefix}:email:${id}`])),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(LOG_LIMITS.storeTimeoutMs),
    });
    if (!del.ok) throw new Error('conversation log eviction failed');
  };
}

/** Reads the newest conversations for the insights page (server only). */
export async function readConversations({ url, token, prefix }, { limit = 200, now = Date.now() } = {}, request = fetch) {
  const call = async (commands) => {
    const response = await request(`${url.replace(/\/$/, '')}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(commands),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error('conversation log unavailable');
    const out = await response.json();
    if (!Array.isArray(out) || out.some((r) => r && r.error)) throw new Error('conversation log error');
    return out.map((r) => r.result);
  };
  const cutoff = now - LOG_LIMITS.retentionDays * 86_400_000;
  const [ids, total] = await call([
    ['ZRANGE', `${prefix}:index`, '+inf', String(cutoff), 'BYSCORE', 'REV', 'LIMIT', '0', String(limit)],
    ['ZCOUNT', `${prefix}:index`, String(cutoff), '+inf'],
  ]);
  const result = [];
  result.total = Number(total) || 0;
  if (!Array.isArray(ids) || !ids.length) return result;
  const got = await call(ids.flatMap((id) => [['LRANGE', `${prefix}:c:${id}`, '0', '-1'], ['GET', `${prefix}:email:${id}`]]));
  const lists = got.filter((_, i) => i % 2 === 0);
  const emails = got.filter((_, i) => i % 2 === 1);
  for (const [i, id] of ids.entries()) {
    const turns = (lists[i] || [])
      .map((raw) => { try { return JSON.parse(raw); } catch { return null; } })
      .filter((t) => t && typeof t.t === 'number' && t.t >= cutoff);
    let email;
    try { email = emails[i] ? JSON.parse(emails[i]).email : undefined; } catch { email = undefined; }
    if (turns.length) result.push(typeof email === 'string' ? { id, turns, email } : { id, turns });
  }
  return result;
}

/** Counts for the insights page: conversations and questions by entry point and outcome, most common questions. */
export function summarise(conversations) {
  const byEntry = { signature: 0, qr: 0, direct: 0 };
  const byOutcome = {};
  const common = new Map();
  let questions = 0, named = 0;
  for (const c of conversations) {
    const first = c.turns[0];
    if (first && first.e in byEntry) byEntry[first.e] += 1;
    if (c.turns.some((t) => t.n)) named += 1;
    for (const t of c.turns) {
      questions += 1;
      byOutcome[t.o] = (byOutcome[t.o] || 0) + 1;
      const key = String(t.q).toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
      if (key) common.set(key, { q: t.q, count: (common.get(key)?.count || 0) + 1 });
    }
  }
  const top = [...common.values()].filter((x) => x.count > 1).sort((a, b) => b.count - a.count).slice(0, 10);
  return { conversations: conversations.length, questions, named, byEntry, byOutcome, top };
}
