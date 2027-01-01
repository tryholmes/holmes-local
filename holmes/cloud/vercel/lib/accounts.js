import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

// Holmes accounts: scrypt password hashes, and random session tokens of which
// only the SHA-256 is stored, so the database never holds a usable secret.
const scrypt = promisify(scryptCallback);
const COST = { N: 32768, r: 8, p: 3 };
const SESSION_DAYS = 365;

export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 256;

export async function hashPassword(password, salt = randomBytes(16), cost = COST) {
  const key = await scrypt(password, salt, 32, { ...cost, maxmem: 128 * 1024 * 1024 });
  return ['scrypt', cost.N, cost.r, cost.p, salt.toString('base64url'), key.toString('base64url')].join('$');
}

export async function passwordIsRight(password, stored) {
  const [, N, r, p, salt] = stored.split('$');
  const actual = await hashPassword(password, Buffer.from(salt, 'base64url'), { N: Number(N), r: Number(r), p: Number(p) });
  const x = Buffer.from(actual);
  const y = Buffer.from(stored);
  return x.length === y.length && timingSafeEqual(x, y);
}

const tokenHash = (token) => createHash('sha256').update(token).digest('hex');

export const normalizeEmail = (raw) => String(raw ?? '').trim().toLowerCase();
export const validEmail = (email) => email.length <= 254 && /^[^\s@]{1,64}@[^\s@.]+(\.[^\s@.]+)*\.\p{L}{2,}$/u.test(email);

export const publicAccount = (a) => ({ id: a.id, name: a.name, email: a.email });

export function bearer(req) {
  const match = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization ?? ''));
  return match ? match[1] : null;
}

// Vercel sets this header itself, so callers can't forge their address.
export const addressOf = (req) => String(req.headers['x-real-ip'] ?? 'unknown');

export async function startSession(q, accountId) {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  await q`INSERT INTO sessions (token_hash, account_id, expires_at) VALUES (${tokenHash(token)}, ${accountId}, ${expires})`;
  return token;
}

export async function endSession(q, req) {
  const token = bearer(req);
  if (token) await q`DELETE FROM sessions WHERE token_hash = ${tokenHash(token)}`;
}

export async function accountFor(q, req) {
  const token = bearer(req);
  if (!token) return null;
  const rows = await q`
    SELECT a.id, a.name, a.email, a.created_at FROM sessions s JOIN accounts a ON a.id = s.account_id
    WHERE s.token_hash = ${tokenHash(token)} AND s.expires_at > now() AND NOT a.disabled`;
  return rows[0] ?? null;
}

// Counts one attempt and says whether it is still within the limit.
export async function allowAttempt(q, key, limit, minutes) {
  const resets = new Date(Date.now() + minutes * 60000).toISOString();
  const rows = await q`
    INSERT INTO attempts (key, count, resets_at) VALUES (${key}, 1, ${resets})
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN attempts.resets_at <= now() THEN 1 ELSE attempts.count + 1 END,
      resets_at = CASE WHEN attempts.resets_at <= now() THEN EXCLUDED.resets_at ELSE attempts.resets_at END
    RETURNING count`;
  return rows[0].count <= limit;
}
