import { createHmac, timingSafeEqual } from 'node:crypto';

// The dashboard is guarded by one admin password (DASHBOARD_PASSWORD). A
// correct password sets a signed cookie that lasts 30 days.
const COOKIE = 'holmes_admin';
const MAX_AGE = 30 * 86400;

const secret = () => {
  const password = process.env.DASHBOARD_PASSWORD;
  if (!password) throw new Error('DASHBOARD_PASSWORD is not set.');
  return `holmes-analytics:${password}`;
};

const sign = (value) => createHmac('sha256', secret()).update(value).digest('base64url');

const same = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};

export function passwordMatches(candidate) {
  return same(candidate ?? '', process.env.DASHBOARD_PASSWORD ?? '\0never');
}

export function sessionCookie() {
  const expires = String(Date.now() + MAX_AGE * 1000);
  return `${COOKIE}=${expires}.${sign(expires)}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Strict`;
}

export const clearedCookie = () => `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;

export function isAdmin(req) {
  const raw = String(req.headers.cookie ?? '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`));
  if (!raw) return false;
  const [expires, mac] = raw.slice(COOKIE.length + 1).split('.');
  return Boolean(expires && mac) && Number(expires) > Date.now() && same(mac, sign(expires));
}
