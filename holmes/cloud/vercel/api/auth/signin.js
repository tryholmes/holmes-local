import { db } from '../../lib/db.js';
import { fail, bodyOf } from '../../lib/http.js';
import {
  MAX_PASSWORD, addressOf, allowAttempt, normalizeEmail, passwordIsRight, publicAccount, startSession,
} from '../../lib/accounts.js';

// POST {email, password} signs in. An unknown email gets its own answer
// because accounts from the old Appwrite server have to be created again; sign
// up already reveals whether an email is taken, so this gives nothing extra away.
export default async function handler(req, res) {
  if (req.method !== 'POST') return fail(res, 405, 'method_not_allowed');
  const body = bodyOf(req);
  const email = normalizeEmail(body.email);
  const { password } = body;
  if (!email || email.length > 254 || typeof password !== 'string' || !password || password.length > MAX_PASSWORD) {
    return fail(res, 400, 'general_argument_invalid');
  }
  try {
    const q = await db();
    const address = addressOf(req);
    const allowed = await allowAttempt(q, `signin:${address}`, 60, 15)
      && await allowAttempt(q, `signin:${address}:${email}`, 10, 15);
    if (!allowed) return fail(res, 429, 'general_rate_limit_exceeded');
    const [account] = await q`SELECT id, name, email, password_hash, disabled FROM accounts WHERE email = ${email}`;
    if (!account) return fail(res, 404, 'user_not_found');
    if (!await passwordIsRight(password, account.password_hash)) return fail(res, 401, 'user_invalid_credentials');
    if (account.disabled) return fail(res, 403, 'user_blocked');
    return res.json({ token: await startSession(q, account.id), user: publicAccount(account) });
  } catch (err) {
    console.error(`Sign in failed: ${err.message}`);
    return fail(res, 500, 'general_server_error');
  }
}
