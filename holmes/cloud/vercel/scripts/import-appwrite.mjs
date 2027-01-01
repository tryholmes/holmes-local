// Copies every row of the Appwrite `holmes` database into the Vercel
// Postgres table, keeping ids and creation dates. Safe to run again: rows
// already copied are updated in place.
//
//   APPWRITE_API_KEY=... DATABASE_URL=... npm run import-appwrite
//
// The key needs the rows.read scope (tables.read is enough on older keys).
import { db, putRow, KINDS } from '../lib/db.js';

const ENDPOINT = process.env.APPWRITE_ENDPOINT ?? 'https://sfo.cloud.appwrite.io/v1';
const PROJECT = process.env.APPWRITE_PROJECT ?? 'holmes';
const KEY = process.env.APPWRITE_API_KEY;
if (!KEY) throw new Error('Set APPWRITE_API_KEY.');

async function page(table, cursor) {
  const queries = [JSON.stringify({ method: 'limit', values: [100] }), JSON.stringify({ method: 'orderAsc', attribute: '$id' })];
  if (cursor) queries.push(JSON.stringify({ method: 'cursorAfter', values: [cursor] }));
  const url = new URL(`${ENDPOINT}/tablesdb/holmes/tables/${table}/rows`);
  queries.forEach((qy) => url.searchParams.append('queries[]', qy));
  const response = await fetch(url, { headers: { 'X-Appwrite-Project': PROJECT, 'X-Appwrite-Key': KEY } });
  if (!response.ok) throw new Error(`${table}: Appwrite answered ${response.status} ${await response.text()}`);
  return (await response.json()).rows;
}

const q = await db();
for (const table of KINDS) {
  let cursor = null;
  let count = 0;
  for (;;) {
    const rows = await page(table, cursor);
    for (const row of rows) {
      const data = Object.fromEntries(Object.entries(row).filter(([k]) => !k.startsWith('$')));
      await putRow(q, table, row.$id, data, row.$createdAt);
    }
    count += rows.length;
    if (rows.length < 100) break;
    cursor = rows[rows.length - 1].$id;
  }
  console.log(`${table}: copied ${count} rows`);
}
