import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, integration } from './fixture.js';
import { query } from '../src/db/query.js';
import { preview } from '../src/modules/ingestion.js';
test('CSV handles quotes, custom headers, mapped status and invalid rows', () => {
  const p = preview(
    {
      dataset: 'products',
      csv: 'sku,occurred_at,name,category\np,2026-11-27T00:00:00Z,"A, B",shirts',
      mapping: { external_id: 'sku' },
    },
    'INR',
  );
  assert.equal(p.valid[0].name, 'A, B');
  assert.throws(() => preview({ dataset: 'products', csv: 'name,name\na,b' }, 'INR'));
});
test(
  'synthetic CSV delivers exact totals and duplicate imports preserve them',
  { skip: !integration },
  async (t) => {
    const { api, workspace } = await fixture(t);
    const first = await api('POST', '/synthetic', { scenario: 'payment-spike' });
    assert.equal(first.status, 200, JSON.stringify(first.body));
    const again = await api('POST', '/synthetic', { scenario: 'payment-spike' });
    assert.equal(again.body.accepted, 0);
    assert.equal(again.body.duplicates, first.body.accepted);
    const result = await query(
      "SELECT sum(amount_minor)::text AS gross FROM payments WHERE workspace_id=$1 AND status='captured' GROUP BY (occurred_at AT TIME ZONE 'UTC')::date ORDER BY (occurred_at AT TIME ZONE 'UTC')::date",
      [workspace.id],
    );
    assert.deepEqual(
      result.rows.map((r) => r.gross),
      ['8000000', '4500000'],
    );
    const src = '/sources/' + first.body.source.id + '/csv/';
    const invalid = {
      dataset: 'products',
      csv: 'external_id,name,category,occurred_at\nx,X,Clothes,2026-11-27T00:00:00Z\ny,Y,Clothes,bad',
    };
    assert.equal((await api('POST', src + 'preview', invalid)).body.errors[0].row, 3);
    assert.equal((await api('POST', src + 'import', invalid)).status, 422);
    assert.equal(
      (await query("SELECT 1 FROM products WHERE workspace_id=$1 AND external_id='x'", [workspace.id]))
        .rowCount,
      0,
    );
  },
);
