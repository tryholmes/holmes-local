import { randomUUID } from 'node:crypto';
import { db, clip } from '../../lib/db.js';
import { fail, bodyOf } from '../../lib/http.js';
import {
  MIN_PASSWORD, MAX_PASSWORD, addressOf, allowAttempt, hashPassword, normalizeEmail, publicAccount, startSession, validEmail,
} from '../../lib/accounts.js';

// POST {name, email, password} creates the account and signs it in.
export default async function handler(req, res) {
  if (req.method !== 'POST') return fail(res, 405, 'method_not_allowed');
  const body = bodyOf(req);
  const email = normalizeEmail(body.email);
  const name = clip(body.name, 128);
  const { password } = body;
  if (!name || !validEmail(email) || typeof password !== 'string'
    || password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) {
    return fail(res, 400, 'general_argument_invalid');
  }
  try {
    const q = await db();
    if (!await allowAttempt(q, `signup:${addressOf(req)}`, 20, 60)) return fail(res, 429, 'general_rate_limit_exceeded');
    const hash = await hashPassword(password);
    const rows = await q`
      INSERT INTO accounts (id, email, name, password_hash) VALUES (${randomUUID()}, ${email}, ${name}, ${hash})
      ON CONFLICT (email) DO NOTHING RETURNING id, name, email`;
    if (!rows[0]) return fail(res, 409, 'user_already_exists');
    return res.status(201).json({ token: await startSession(q, rows[0].id), user: publicAccount(rows[0]) });
  } catch (err) {
    console.error(`Sign up failed: ${err.message}`);
    return fail(res, 500, 'general_server_error');
  }
}
