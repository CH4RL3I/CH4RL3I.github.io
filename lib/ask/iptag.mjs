// A short one-way tag for a visitor's network address, used only as a Redis counter key for per-visitor
// daily caps (the keys expire within two days). Keyed with the server-only store token, so the tag cannot be
// reversed by hashing every IPv4 address; the address itself is never stored.
import { createHmac } from 'node:crypto';

export function ipTag(secret, ip, day) {
  return createHmac('sha256', String(secret)).update(`gappa-me:ip:${day}:${ip || 'unknown'}`).digest('base64url').slice(0, 22);
}
