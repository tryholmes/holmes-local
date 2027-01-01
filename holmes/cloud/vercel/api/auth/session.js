import { db } from '../../lib/db.js';
import { fail } from '../../lib/http.js';
import { accountFor, endSession, publicAccount } from '../../lib/accounts.js';

// GET returns the signed in account, DELETE signs this Mac out.
export default async function handler(req, res) {
  try {
    const q = await db();
    if (req.method === 'DELETE') {
      await endSession(q, req);
      return res.json({ ok: true });
    }
    if (req.method !== 'GET') return fail(res, 405, 'method_not_allowed');
    const account = await accountFor(q, req);
    return account ? res.json({ user: publicAccount(account) }) : fail(res, 401, 'user_unauthorized');
  } catch (err) {
    console.error(`Session check failed: ${err.message}`);
    return fail(res, 500, 'general_server_error');
  }
}
