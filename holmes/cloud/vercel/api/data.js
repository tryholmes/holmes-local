import { db, KINDS } from '../lib/db.js';
import { isAdmin } from '../lib/auth.js';

// Everything the dashboard draws, for signed in admins only. Rows come back
// in the same shape Appwrite returned them ($id, $createdAt, then the fields).
export default async function handler(req, res) {
  if (!isAdmin(req)) return res.status(401).json({ error: 'Sign in first.' });
  try {
    const q = await db();
    const rows = await q`SELECT kind, id, created_at, updated_at, data FROM analytics_rows ORDER BY created_at`;
    const out = Object.fromEntries(KINDS.map((k) => [k, []]));
    for (const r of rows) {
      out[r.kind]?.push({ $id: r.id, $createdAt: new Date(r.created_at).toISOString(), $updatedAt: new Date(r.updated_at).toISOString(), ...r.data });
    }
    return res.json(out);
  } catch (err) {
    console.error(`Could not read analytics: ${err.message}`);
    return res.status(500).json({ error: 'Could not read analytics.' });
  }
}
