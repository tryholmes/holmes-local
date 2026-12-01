import { passwordMatches, sessionCookie, clearedCookie, isAdmin } from '../lib/auth.js';

// GET says whether this browser is signed in, POST {password} signs in,
// DELETE signs out.
export default function handler(req, res) {
  if (req.method === 'GET') return res.json({ admin: isAdmin(req) });
  if (req.method === 'DELETE') {
    res.setHeader('Set-Cookie', clearedCookie());
    return res.json({ admin: false });
  }
  if (req.method === 'POST') {
    if (!passwordMatches(req.body?.password)) return res.status(401).json({ admin: false, error: 'That password is wrong.' });
    res.setHeader('Set-Cookie', sessionCookie());
    return res.json({ admin: true });
  }
  return res.status(405).json({ error: 'Use GET, POST or DELETE.' });
}
