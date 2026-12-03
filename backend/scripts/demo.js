import '../src/config/env.js';
import { query, transaction } from '../src/db/query.js';
import { closeDatabasePool } from '../src/db/pool.js';
import { migrate } from './migrate.js';
import { seedScenario } from '../src/modules/ingestion.js';
import { detectPeriod } from '../src/modules/metrics.js';
import { startJob, runJob } from '../src/modules/investigations.js';
try {
  await migrate();
  const w = await transaction(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(40573004)');
    let {
      rows: [u],
    } = await db.query('SELECT id FROM users WHERE demo=true ORDER BY created_at LIMIT 1');
    if (!u)
      u = (
        await db.query(
          "INSERT INTO users(email,password_hash,demo) VALUES('fashionkart-demo@insighttrace.invalid','disabled',true) RETURNING id",
        )
      ).rows[0];
    let {
      rows: [w],
    } = await db.query(
      'SELECT * FROM workspaces WHERE owner_id=$1 AND synthetic ORDER BY created_at LIMIT 1',
      [u.id],
    );
    if (!w)
      w = (
        await db.query(
          "INSERT INTO workspaces(owner_id,name,synthetic) VALUES($1,'FashionKart',true) RETURNING *",
          [u.id],
        )
      ).rows[0];
    return w;
  });
  const {
    rows: [ready],
  } = await query(
    "SELECT s.id FROM data_sources s WHERE s.workspace_id=$1 AND s.synthetic AND s.name=$2 AND EXISTS (SELECT 1 FROM ingestion_runs r WHERE r.source_id=s.id AND r.workspace_id=s.workspace_id AND r.method='synthetic CSV' AND r.status='completed')",
    [w.id, 'FashionKart · payment-spike'],
  );
  const source = ready ?? (await seedScenario(w, 'payment-spike')).source;
  const incidents = await detectPeriod(w, { date: '2026-11-27', source: source.id });
  console.log('Read-only FashionKart demo ready:', incidents.length, 'incidents.');
  if (process.argv.includes('--report')) {
    const incident = incidents.find((x) => x.metric === 'revenue_minor');
    const prior = await query(
      "SELECT id FROM investigations WHERE workspace_id=$1 AND anomaly_id=$2 AND status='completed'",
      [w.id, incident.id],
    );
    if (!prior.rowCount) {
      const task = await startJob(w, incident.id);
      await runJob(w, task);
      const {
        rows: [status],
      } = await query('SELECT status,error FROM investigations WHERE id=$1', [task.job.id]);
      console.log('Saved demo investigation:', status);
      if (status.status !== 'completed') process.exitCode = 1;
    }
  }
} finally {
  await closeDatabasePool();
}
