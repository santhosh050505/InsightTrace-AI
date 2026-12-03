import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, integration } from './fixture.js';
import { classify, findFeedback } from '../src/modules/feedback.js';
import { evidenceTool } from '../src/ai/evidence.js';
test(
  'classification cache, untrusted text, scoped full-text ranking and direct order evidence',
  { skip: !integration },
  async (t) => {
    const { workspace, api } = await fixture(t);
    const src = (await api('POST', '/synthetic', { scenario: 'payment-spike' })).body.source;
    let calls = 0;
    async function mock(w, p, args) {
      calls++;
      return {
        value: {
          reviews: args.data.map((r) => ({
            id: r.id,
            sentiment: 'negative',
            aspects: ['payment'],
            issues: ['payment_timeout'],
          })),
        },
      };
    }
    while ((await classify(workspace.id, src.id, mock)).classified) {}
    const before = calls;
    await classify(workspace.id, src.id, mock);
    assert.equal(calls, before);
    const hits = await findFeedback(workspace.id, {
      q: 'UPI timeout',
      category: 'payment',
      product: 'shirt',
    });
    assert.ok(hits.length > 0);
    assert.ok(hits.every((h) => /UPI/.test(h.text)));
    assert.equal((await findFeedback(crypto.randomUUID(), { q: 'UPI' })).length, 0);
    assert.equal((await findFeedback(workspace.id, { q: 'balloon' })).length, 0);
    const incident = (await api('POST', '/anomalies/detect', { date: '2026-11-27', source: src.id }))
      .body[0];
    const evidence = await evidenceTool(workspace, incident, {
      tool: 'getFeedbackIssueStatistics',
      query: 'UPI',
    });
    assert.ok(evidence[0].current.related > evidence[0].baseline.related);
    assert.equal(evidence[0].current.linked_failures, evidence[0].current.related);
    assert.equal(evidence[0].current.complaints, 13);
    assert.equal(evidence[0].current.complaint_rate, 13 / 14);
    await assert.rejects(
      evidenceTool(workspace, incident, {
        tool: 'getRevenueComparison',
        query: '',
        workspace_id: crypto.randomUUID(),
      }),
    );
  },
);
