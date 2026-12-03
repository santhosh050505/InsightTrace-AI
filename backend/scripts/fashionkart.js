import '../src/config/env.js';
import dotenv from 'dotenv';
import pg from 'pg';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { datasets, fashionkart } from '../../demo/fashionkart.js';
import { getDatabasePoolConfig } from '../src/db/pool.js';
dotenv.config({ path: fileURLToPath(new URL('../../.local/source-setup.env', import.meta.url)) });
async function prepare(db) {
  await db.query('BEGIN');
  try {
    await db.query(`CREATE SCHEMA IF NOT EXISTS fashionkart;
   CREATE TABLE IF NOT EXISTS fashionkart.outbox(sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,event_id text UNIQUE NOT NULL,dataset text NOT NULL,payload jsonb NOT NULL,delivered_at timestamptz);
   CREATE OR REPLACE VIEW fashionkart.reporting_events AS SELECT sequence,dataset,payload FROM fashionkart.outbox;
   REVOKE ALL ON SCHEMA fashionkart FROM PUBLIC;
   GRANT USAGE ON SCHEMA fashionkart TO fashionkart_reader;
   GRANT SELECT ON fashionkart.reporting_events TO fashionkart_reader;`);
    const data = fashionkart();
    for (const type of datasets)
      for (const row of data[type])
        await db.query(
          'INSERT INTO fashionkart.outbox(event_id,dataset,payload) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
          [type + ':' + row.external_id, type, row],
        );
    await db.query('COMMIT');
    console.log('FashionKart reporting view and durable outbox ready.');
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  }
}
export async function send(
  db,
  {
    endpoint = process.env.INGEST_URL,
    key = process.env.INGEST_KEY,
    transport = fetch,
    wait = sleep,
  } = {},
) {
  const url = new URL(endpoint);
  if (
    url.protocol !== 'https:' &&
    !(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname))
  )
    throw new Error('HTTPS required for remote ingestion.');
  if (!key) throw new Error('Configure INGEST_KEY for the destination source.');
  while (true) {
    const { rows } = await db.query(
      'SELECT sequence,event_id,dataset,payload FROM fashionkart.outbox WHERE delivered_at IS NULL ORDER BY sequence LIMIT 50',
    );
    if (!rows.length) break;
    const events = rows.map((r) => ({
      version: 1,
      eventId: r.event_id,
      dataset: r.dataset,
      row: r.payload,
    }));
    let delivered = false;
    for (let attempt = 0; attempt < 4; attempt++) {
      const r = await transport(url, {
        method: 'POST',
        redirect: 'error',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ events }),
        signal: AbortSignal.timeout(15000),
      }).catch(() => null);
      if (r?.ok) {
        const result = await r.json();
        if (result.accepted + result.duplicates === rows.length && result.rejected === 0) {
          delivered = true;
          break;
        }
      }
      if (r && r.status < 500 && r.status !== 429) break;
      await wait(200 * 2 ** attempt);
    }
    if (!delivered) throw new Error('Delivery unconfirmed. Events remain in the outbox.');
    await db.query('UPDATE fashionkart.outbox SET delivered_at=now() WHERE sequence=ANY($1::bigint[])', [
      rows.map((r) => r.sequence),
    ]);
  }
  console.log('Outbox delivered.');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = new pg.Client(getDatabasePoolConfig({ DATABASE_URL: process.env.DEMO_SETUP_URL }));
  await db.connect();
  try {
    if (process.argv[2] === 'send') await send(db);
    else await prepare(db);
  } finally {
    await db.end();
  }
}
