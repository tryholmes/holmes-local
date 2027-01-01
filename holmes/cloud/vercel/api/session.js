import { db } from '../lib/db.js';
import { allowAttempt, addressOf } from '../lib/accounts.js';
import { passwordMatches, sessionCookie, clearedCookie, isAdmin } from '../lib/auth.js';

// GET says whether this browser is signed in, POST {password} signs in,
// DELETE signs out.
export default async function handler(req, res) {
  if (req.method === 'GET') return res.json({ admin: isAdmin(req) });
  if (req.method === 'DELETE') {
    res.setHeader('Set-Cookie', clearedCookie());
    return res.json({ admin: false });
  }
  if (req.method === 'POST') {
    if (!await allowAttempt(await db(), `admin:${addressOf(req)}`, 10, 15)) {
      return res.status(429).json({ admin: false, error: 'Too many attempts. Wait 15 minutes, then try again.' });
    }
    if (!passwordMatches(req.body?.password)) return res.status(401).json({ admin: false, error: 'That password is wrong.' });
    res.setHeader('Set-Cookie', sessionCookie());
    return res.json({ admin: true });
  }
  return res.status(405).json({ error: 'Use GET, POST or DELETE.' });
}
