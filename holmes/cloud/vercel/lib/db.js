import { neon } from '@neondatabase/serverless';

// Every analytics row lives in one table, keyed by its kind (downloads,
// installs, users, sign_ins) and id. The fields stay in a JSON column so rows
// copied from Appwrite keep exactly the shape the dashboard already reads.
export const KINDS = ['downloads', 'installs', 'users', 'sign_ins'];

let ready = null;

export function sql() {
  const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
  if (!url) throw new Error('DATABASE_URL is not set.');
  return neon(url);
}

export async function db() {
  const q = sql();
  ready ??= q`
    CREATE TABLE IF NOT EXISTS analytics_rows (
      kind text NOT NULL,
      id text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      data jsonb NOT NULL DEFAULT '{}'::jsonb,
      PRIMARY KEY (kind, id)
    )`.catch((err) => { ready = null; throw err; });
  await ready;
  return q;
}

export async function getRow(q, kind, id) {
  const rows = await q`SELECT data FROM analytics_rows WHERE kind = ${kind} AND id = ${id}`;
  return rows[0]?.data ?? null;
}

// Inserts the first time, otherwise replaces the fields while keeping created_at.
export async function putRow(q, kind, id, data, createdAt = null) {
  await q`
    INSERT INTO analytics_rows (kind, id, data, created_at)
    VALUES (${kind}, ${id}, ${JSON.stringify(data)}::jsonb, COALESCE(${createdAt}::timestamptz, now()))
    ON CONFLICT (kind, id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`;
}

export const clip = (value, max) => {
  if (value === undefined || value === null) return null;
  const text = String(value).trim().slice(0, max);
  return text.length > 0 ? text : null;
};

// Vercel fills the visitor's country on every request.
export const countryOf = (req) => clip(req.headers['x-vercel-ip-country'], 8)?.toUpperCase() ?? null;
