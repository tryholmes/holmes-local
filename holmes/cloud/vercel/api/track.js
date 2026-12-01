import { randomUUID } from 'node:crypto';
import { db, getRow, putRow, clip, countryOf } from '../lib/db.js';

// Holmes calls this on launch ("install") and after signing in ("signin").
// A signin must carry an Appwrite JWT (Authorization: Bearer <jwt>). The email
// and name always come from that verified account, never from the body, and
// accounts whose email is not verified yet are refused.
const APPWRITE_ENDPOINT = process.env.APPWRITE_ENDPOINT ?? 'https://sfo.cloud.appwrite.io/v1';
const APPWRITE_PROJECT = process.env.APPWRITE_PROJECT ?? 'holmes';
const INSTALL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function verifiedAccount(req) {
  const jwt = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!jwt) return null;
  const response = await fetch(`${APPWRITE_ENDPOINT}/account`, {
    headers: { 'X-Appwrite-Project': APPWRITE_PROJECT, 'X-Appwrite-JWT': jwt },
    signal: AbortSignal.timeout(4000),
  });
  return response.ok ? response.json() : null;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Send a POST request.' });

  const body = typeof req.body === 'object' && req.body !== null ? req.body : {};
  const event = body.event;
  if (event !== 'install' && event !== 'signin') {
    return res.status(400).json({ ok: false, error: 'event must be install or signin.' });
  }
  const installId = String(body.install_id ?? '').toLowerCase();
  if (!INSTALL_ID.test(installId)) {
    return res.status(400).json({ ok: false, error: 'install_id must be a UUID.' });
  }

  let user = null;
  if (event === 'signin') {
    try {
      user = await verifiedAccount(req);
    } catch {
      return res.status(502).json({ ok: false, error: 'Could not check the account.' });
    }
    if (!user) return res.status(401).json({ ok: false, error: 'Sign in before sending a signin event.' });
    if (!user.emailVerification) {
      return res.status(403).json({ ok: false, error: 'Verify your email address before signing in.' });
    }
  }

  const now = new Date().toISOString();
  const device = {
    holmes_version: clip(body.holmes_version, 32),
    macos_version: clip(body.macos_version, 32),
    mac_model: clip(body.mac_model, 64),
    region: clip(body.region, 8),
    country: countryOf(req),
  };

  try {
    const q = await db();
    const install = await getRow(q, 'installs', installId);
    await putRow(q, 'installs', installId, {
      ...install,
      ...device,
      locale: clip(body.locale, 32),
      last_seen: now,
      launches: (install?.launches ?? 0) + 1,
      first_seen: install?.first_seen ?? now,
      user_id: user ? clip(user.$id, 36) : install?.user_id ?? null,
    });

    if (user) {
      const userId = clip(user.$id, 36);
      const existing = await getRow(q, 'users', userId);
      await putRow(q, 'users', userId, {
        ...existing,
        ...device,
        email: clip(user.email, 320),
        name: clip(user.name, 128),
        install_id: installId,
        last_sign_in_at: now,
        sign_ins: (existing?.sign_ins ?? 0) + 1,
        signed_up_at: existing?.signed_up_at ?? user.$createdAt ?? now,
      });
      // One row per sign in, so the dashboard can chart sign ins per day.
      await putRow(q, 'sign_ins', randomUUID(), {
        user_id: userId,
        new_account: !existing,
        region: device.region,
        country: device.country,
        holmes_version: device.holmes_version,
        macos_version: device.macos_version,
      });
    }
    return res.json({ ok: true });
  } catch (err) {
    console.error(`Could not record the ${event} event: ${err.message}`);
    return res.status(500).json({ ok: false, error: 'Holmes could not record this event.' });
  }
}
