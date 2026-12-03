import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { fixture, integration } from './fixture.js';
import { getDatabasePoolConfig } from '../src/db/pool.js';
import { send } from '../scripts/fashionkart.js';
test(
  'FashionKart outbox retries a lost acknowledgement against live Express',
  { skip: !integration || !process.env.DEMO_SETUP_URL },
  async (t) => {
    const { api, origin } = await fixture(t);
    const src = (await api('POST', '/sources', { name: 'Sender' })).body;
    const { key } = (await api('POST', '/sources/' + src.id + '/keys', {})).body;
    const db = new pg.Client(getDatabasePoolConfig({ DATABASE_URL: process.env.DEMO_SETUP_URL }));
    await db.connect();
    try {
      await db.query('BEGIN');
      // Delivered markers stay inside this test transaction and are rolled back.
      let attempts = 0;
      await send(db, {
        endpoint: origin + '/api/v1/ingest/events',
        key,
        wait: async () => {},
        transport: async (url, options) => {
          const response = await fetch(url, options);
          if (++attempts === 1) {
            await response.arrayBuffer();
            throw Error('Acknowledgement lost');
          }
          return response;
        },
      });
      const history = (await api('GET', '/sources/' + src.id + '/history')).body;
      assert.ok(history.some((r) => r.duplicates > 0));
      assert.equal((await api('GET', '/metrics?date=2026-11-27')).body.current.revenue_minor, '4500000');
    } finally {
      await db.query('ROLLBACK');
      await db.end();
    }
  },
);
