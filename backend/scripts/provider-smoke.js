import '../src/config/env.js';
import { fixture } from '../tests/fixture.js';
import { classify } from '../src/modules/feedback.js';
import { runJob, startJob } from '../src/modules/investigations.js';
import { datasets, fashionkart, toCsv } from '../../demo/fashionkart.js';
const cleanup = [];
try {
  if (process.env.AI_PROVIDER === 'gemini') {
    if (!process.env.GEMINI_API_KEY)
      throw new Error('Set a backend-only free-tier Gemini key before running this check.');
    const model = process.env.AI_MODEL || 'gemini-3.1-flash-lite';
    const res = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model),
      {
        headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY },
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!res.ok || !(await res.json()).supportedGenerationMethods?.includes('generateContent'))
      throw new Error('This project cannot generate with the configured Gemini model.');
  }
  const { api, workspace } = await fixture({ after: (fn) => cleanup.push(fn) });
  const source = (await api('POST', '/sources', { name: 'FashionKart synthetic CSV smoke' })).body;
  const records = fashionkart();
  for (const dataset of datasets) {
    const input = { dataset, csv: toCsv(records[dataset]) },
      path = '/sources/' + source.id + '/csv/';
    const preview = await api('POST', path + 'preview', input);
    if (preview.status !== 200 || preview.body.errors.length)
      throw Error('CSV preview failed for ' + dataset);
    const imported = await api('POST', path + 'import', input);
    if (imported.status !== 200 || imported.body.accepted !== records[dataset].length)
      throw Error('CSV commit failed for ' + dataset);
  }
  const batch = await classify(workspace.id, source.id, undefined, 2);
  console.log('Classification', batch);
  const reviews = (await api('GET', '/feedback?source=' + source.id)).body.filter((r) => r.sentiment);
  console.log(
    'Synthetic labels',
    reviews.map((r) => ({ id: r.external_id, sentiment: r.sentiment, issues: r.issues })),
  );
  const incident = (
    await api('POST', '/anomalies/detect', { source: source.id, date: '2026-11-27' })
  ).body.find((i) => i.metric === 'revenue_minor');
  const task = await startJob(workspace, incident.id);
  const start = Date.now();
  await runJob(workspace, task);
  const saved = (await api('GET', '/investigations/' + task.job.id)).body;
  console.log(
    'Investigation',
    JSON.stringify({
      status: saved.status,
      error: saved.error,
      latencyMs: Date.now() - start,
      calls: saved.calls,
      tokens: saved.tokens,
      tools: saved.steps.map((s) => s.tool),
      summary: saved.report?.summary,
      findings: saved.report?.findings.length,
    }),
  );
  if (saved.status !== 'completed') process.exitCode = 1;
} finally {
  for (const fn of cleanup) await fn();
}
