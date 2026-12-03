import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, integration } from './fixture.js';
import { startJob, runJob } from '../src/modules/investigations.js';
test(
  'CSV to saved evidence-backed report, reopen, invalid evidence rejection and stored partial steps',
  { skip: !integration },
  async (t) => {
    const { api, workspace } = await fixture(t);
    const src = (await api('POST', '/synthetic', { scenario: 'payment-spike' })).body.source;
    const anomaly = (await api('POST', '/anomalies/detect', { source: src.id, date: '2026-11-27' }))
      .body[0];
    await assert.rejects(startJob(workspace, crypto.randomUUID()), { status: 404 });
    const correction = await api('POST', '/sources/' + src.id + '/csv/import', {
      dataset: 'payments',
      csv: 'external_id,occurred_at,status,amount_minor,currency,method\nlate-receipt,2026-11-27T10:30:00Z,captured,10000,INR,CARD',
    });
    assert.equal(correction.body.accepted, 1);
    const job = await startJob(workspace, anomaly.id);
    await assert.rejects(startJob(workspace, anomaly.id), { status: 409 });
    let calls = 0;
    const mock = async (w, p, { schema, instruction }) => {
      calls++;
      return {
        value: schema.parse(
          instruction.includes('additional read-only')
            ? { tool: 'getOrderStatistics', query: '' }
            : { evidenceIds: ['E1'], actions: ['Check source coverage and late arrivals.'] },
        ),
        tokens: 20,
      };
    };
    await runJob(workspace, job, mock);
    for (let i = 0; i < 2; i++) {
      const r = (await api('GET', '/investigations/' + job.job.id)).body;
      assert.equal(r.status, 'completed', r.error);
      assert.equal(r.calls, 2);
      assert.equal(r.tokens, 40);
      assert.equal(r.report.comparison.current, '4510000');
      assert.equal(r.report.detectedComparison.current, '4500000');
      const evidence = r.steps.flatMap((s) => s.entries);
      assert.ok(
        r.report.findings.every((f) => f.evidenceIds.every((id) => evidence.some((e) => e.id === id))),
      );
      assert.ok(evidence.some((e) => e.record?.text?.includes('UPI')));
      assert.ok(r.report.limitations.length);
    }
    assert.equal(calls, 2);
    assert.ok((await api('GET', '/search?q=revenue')).body.reports.length);
    assert.ok(
      (await api('GET', '/search?q=late%20arrivals')).body.reports.some(
        (r) => r.id === job.job.id && r.excerpt.includes('late arrivals'),
      ),
    );
    for (const invalid of [
      { tool: 'arbitrary', query: '' },
      { tool: 'finish', query: '', workspace_id: crypto.randomUUID() },
    ]) {
      const j = await startJob(workspace, anomaly.id);
      await runJob(workspace, j, async () => ({ value: invalid }));
      assert.equal((await api('GET', '/investigations/' + j.job.id)).body.status, 'failed');
    }
    const bad = await startJob(workspace, anomaly.id);
    await runJob(workspace, bad, async (w, p, args) => ({
      value: args.instruction.includes('additional read-only')
        ? { tool: 'finish', query: '' }
        : { evidenceIds: ['E999'], actions: [] },
    }));
    const failed = (await api('GET', '/investigations/' + bad.job.id)).body;
    assert.equal(failed.status, 'failed');
    assert.equal(failed.report, null);
    assert.ok(failed.steps.length);
  },
);
