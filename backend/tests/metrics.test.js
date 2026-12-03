import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, integration } from './fixture.js';
import { detect, periods } from '../src/modules/metrics.js';
test(
  'DST repeat and shorter prior month retain the real elapsed cutoff',
  { skip: !integration },
  async (t) => {
    const { workspace } = await fixture(t);
    const dst = await periods(
      { ...workspace, timezone: 'America/New_York' },
      { period: 'day' },
      '2026-11-01T05:30:00Z',
    );
    assert.equal(dst.current_to.toISOString(), '2026-11-01T05:30:00.000Z');
    assert.equal(dst.baseline_to.toISOString(), '2026-10-31T05:30:00.000Z');
    const month = await periods(
      { ...workspace, timezone: 'UTC' },
      { period: 'month' },
      '2026-03-30T15:00:00Z',
    );
    assert.equal(month.baseline_from.toISOString(), '2026-02-01T00:00:00.000Z');
    assert.equal(month.baseline_to.toISOString(), '2026-03-01T00:00:00.000Z');
  },
);
test('unknown observations, zero baselines and small samples suppress incidents', () => {
  for (const base of [0, null, 2])
    assert.deepEqual(
      detect(
        { threshold: 0.25, min_sample: 10 },
        { revenue_minor: 0, payment_attempts: 3 },
        { revenue_minor: base, payment_attempts: 3 },
      ),
      [],
    );
});
test(
  'SQL analytics, equivalent windows, missing data, incident deduplication',
  { skip: !integration },
  async (t) => {
    const { api } = await fixture(t);
    const source = (await api('POST', '/synthetic', { scenario: 'payment-spike' })).body.source.id;
    const p = { date: '2026-11-27', source };
    const { body: r, status } = await api('GET', '/metrics?' + new URLSearchParams(p));
    assert.equal(status, 200, JSON.stringify(r));
    assert.equal(r.current.revenue_minor, '4500000');
    assert.equal(r.baseline.methods.find((m) => m.method === 'UPI').captured, 60);
    assert.equal(r.range.current_from, '2026-11-26T18:30:00.000Z');
    for (const period of ['week', 'month', 'custom'])
      assert.equal(
        (
          await api(
            'GET',
            '/metrics?' + new URLSearchParams({ ...p, period, from: '2026-11-26', to: '2026-11-28' }),
          )
        ).status,
        200,
      );
    const detected = await api('POST', '/anomalies/detect', p);
    assert.equal(detected.body.find((i) => i.metric === 'revenue_minor').details.change, -0.4375);
    await api('POST', '/anomalies/detect', p);
    assert.equal((await api('GET', '/anomalies')).body.length, 2);
    const absent = await api('GET', '/metrics?date=2026-11-29');
    assert.equal(absent.body.current.revenue_minor, null);
  },
);
