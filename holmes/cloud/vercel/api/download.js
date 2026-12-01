import { randomUUID } from 'node:crypto';
import { db, putRow, clip, countryOf } from '../lib/db.js';

// Every Download button on the Holmes website points here (also served at
// /download). The click is recorded, then the visitor lands on the releases
// page. Link previews and crawlers are redirected but not counted.
const RELEASES_URL = 'https://github.com/tryholmes/holmes-local/releases';
const AUTOMATED_AGENT = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|curl|wget|python|headless/i;

export default async function handler(req, res) {
  const agent = String(req.headers['user-agent'] ?? '');
  if (req.method === 'GET' && !AUTOMATED_AGENT.test(agent)) {
    try {
      const q = await db();
      await putRow(q, 'downloads', randomUUID(), {
        country: countryOf(req),
        continent: null,
        referrer: clip(req.headers.referer ?? req.headers.referrer, 512),
        user_agent: clip(agent, 512),
        source: clip(req.query?.source ?? 'website', 64),
      });
    } catch (err) {
      // Never block the download because the counter failed.
      console.error(`Could not record the download: ${err.message}`);
    }
  }
  res.setHeader('Cache-Control', 'no-store');
  res.redirect(302, RELEASES_URL);
}
