import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, integration } from './fixture.js';
import { demoClient } from '../src/modules/connectors.js';
import { fashionkart } from '../../demo/fashionkart.js';
test(
  'source key scope, rotation, event replay, late update and revocation',
  { skip: !integration },
  async (t) => {
    const { api, workspace, request } = await fixture(t);
    const src = (await api('POST', '/sources', { name: 'FashionKart API' })).body,
      base = '/sources/' + src.id;
    const raw = (await api('POST', base + '/keys', {})).body.key;
    const ev = { version: 1, eventId: 'event1', dataset: 'products', row: fashionkart().products[0] };
    const send = (events, key = raw) => request('POST', '/api/v1/ingest/events', { events }, key);
    assert.equal((await send([ev])).body.accepted, 1);
    assert.equal((await send([ev])).body.duplicates, 1);
    assert.equal((await send([{ ...ev, row: { ...ev.row, name: 'Changed' } }])).status, 409);
    assert.equal((await send([{ ...ev, workspace_id: workspace.id }])).status, 400);
    const failed = await send([ev, { ...ev, eventId: 'broken', row: {} }]);
    assert.equal(failed.body.rejected, 2);
    assert.equal(failed.body.accepted, 0);
    const runs = (await api('GET', base + '/history')).body;
    assert.ok(runs.some((r) => r.status === 'rejected' && r.errors[0].rejected === 2));
    assert.equal((await request('GET', '/api/v1/workspaces', undefined, raw)).status, 401);
    assert.equal(
      (
        await send([
          {
            ...ev,
            eventId: 'v2',
            row: { ...ev.row, name: 'Newer', updated_at: '2026-11-27T01:00:00Z' },
          },
        ])
      ).body.accepted,
      1,
    );
    assert.equal((await send([{ ...ev, eventId: 'late' }])).body.duplicates, 1);
    const rotated = (await api('POST', base + '/keys', {})).body.key;
    assert.equal((await send([ev])).status, 401);
    const active = (await api('GET', base + '/keys')).body.find((x) => !x.revoked_at);
    assert.equal((await api('DELETE', base + '/keys/' + active.id)).status, 204);
    assert.equal((await send([ev], rotated)).status, 401);
    assert.equal((await api('POST', base + '/sync', { host: 'untrusted' })).status, 400);
  },
);
test(
  'approved view sync resumes, deduplicates CSV and denies source writes',
  { skip: !integration || !process.env.DEMO_SOURCE_URL },
  async (t) => {
    const { api } = await fixture(t);
    const src = (await api('POST', '/sources/fashionkart', {})).body;
    const client = demoClient();
    await client.connect();
    try {
      await client.query('BEGIN');
      await assert.rejects(
        client.query(
          "INSERT INTO fashionkart.outbox(event_id,dataset,payload) VALUES('permission-check','products','{}')",
        ),
        { code: '42501' },
      );
      await client.query('ROLLBACK');
    } finally {
      await client.end();
    }
    let seen = 0,
      r;
    do {
      r = await api('POST', '/sources/' + src.id + '/sync', {});
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.body.duplicates, 0);
      seen += r.body.accepted;
    } while (r.body.hasMore);
    assert.ok(seen > 600);
    const seeded = await api('POST', '/synthetic', { scenario: 'payment-spike' });
    assert.equal(seeded.body.accepted, 0);
    assert.equal(seeded.body.duplicates, seen);
    assert.equal(
      (await api('GET', '/metrics?date=2026-11-27&source=' + src.id)).body.current.revenue_minor,
      '4500000',
    );
    assert.equal((await api('POST', '/sources/' + src.id + '/sync', {})).body.duplicates, 0);
  },
);
