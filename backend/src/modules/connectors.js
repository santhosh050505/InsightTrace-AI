import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import pg from 'pg';
import { z } from 'zod';
import { check, route, id, HttpError } from '../http.js';
import { query, transaction } from '../db/query.js';
import { getDatabasePoolConfig } from '../db/pool.js';
import { digest, writable, limit } from './accounts.js';
import { dataset, normalize, writeRow, recordRun } from './ingestion.js';

export const ingest = Router();
const event = z.strictObject({
  version: z.literal(1),
  eventId: z.string().min(1).max(150),
  dataset,
  row: z.record(z.string(), z.unknown()),
});
const batch = z.strictObject({ events: z.array(event).min(1).max(100) });
ingest.post(
  '/events',
  limit(180, 60000),
  route(async (req, res) => {
    const raw = req.get('authorization')?.match(/^Bearer (itk_[a-f0-9]{64})$/)?.[1];
    check(raw, 401, 'Invalid ingestion key.');
    let scope;
    try {
      const counts = await transaction(async (db) => {
        const {
          rows: [key],
        } = await db.query(
          'SELECT k.*,w.currency FROM ingestion_keys k JOIN workspaces w ON w.id=k.workspace_id WHERE key_hash=$1 AND revoked_at IS NULL FOR UPDATE OF k',
          [digest(raw)],
        );
        check(key, 401, 'Invalid ingestion key.');
        scope = { workspace: key.workspace_id, source: key.source_id };
        const { events } = batch.parse(req.body);
        let accepted = 0;
        for (const e of events) {
          const row = normalize(e.dataset, e.row, key.currency),
            hash = digest(JSON.stringify([e.dataset, row]));
          const { rowCount } = await db.query(
            'INSERT INTO received_events(workspace_id,source_id,event_id,payload_hash) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',
            [key.workspace_id, key.source_id, e.eventId, hash],
          );
          if (rowCount) accepted += await writeRow(db, key.workspace_id, key.source_id, e.dataset, row);
          else {
            const {
              rows: [prior],
            } = await db.query(
              'SELECT payload_hash FROM received_events WHERE workspace_id=$1 AND source_id=$2 AND event_id=$3',
              [key.workspace_id, key.source_id, e.eventId],
            );
            check(prior.payload_hash === hash, 409, 'Event ID already belongs to a different payload.');
          }
        }
        await recordRun(db, key.workspace_id, key.source_id, 'api', accepted, events.length - accepted);
        await db.query('UPDATE ingestion_keys SET last_used=now() WHERE id=$1', [key.id]);
        return { accepted, duplicates: events.length - accepted, rejected: 0 };
      });
      res.json(counts);
    } catch (error) {
      if (!scope) throw error;
      const validation = error instanceof z.ZodError;
      if (!validation && !(error instanceof HttpError) && error.code !== '23503') throw error;
      const status = validation ? 400 : (error.status ?? 422);
      const message = validation
        ? 'Invalid event fields.'
        : error instanceof HttpError
          ? error.message
          : 'Referenced record is missing from this source.';
      const rejected = Array.isArray(req.body?.events) ? req.body.events.length : 0;
      const fields = validation ? error.issues.slice(0, 10).map((i) => i.path.join('.')) : undefined;
      await recordRun({ query }, scope.workspace, scope.source, 'api', 0, 0, [
        { message, rejected, fields },
      ]);
      res.status(status).json({ accepted: 0, duplicates: 0, rejected, error: { message, fields } });
    }
  }),
);
export function demoClient(url = process.env.DEMO_SOURCE_URL) {
  check(url, 503, 'The demo connector has not been configured.');
  const config = getDatabasePoolConfig({ DATABASE_URL: url });
  return new pg.Client({
    ...config,
    statement_timeout: 5000,
    application_name: 'insighttrace_demo_reader',
  });
}
export async function syncSource(w, s) {
  check(
    s.synthetic && s.name === 'FashionKart · payment-spike' && w.currency === 'INR',
    403,
    'Sync is restricted to the configured FashionKart payment-spike source.',
  );
  const reader = demoClient();
  try {
    await reader.connect();
    await reader.query('BEGIN READ ONLY');
    const safe =
      await reader.query(`SELECT current_user='fashionkart_reader' AND NOT rolsuper AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication AND NOT rolbypassrls
   AND NOT has_schema_privilege(current_user,'fashionkart','CREATE') AND NOT has_table_privilege(current_user,'fashionkart.outbox','INSERT,UPDATE,DELETE,TRUNCATE') AND NOT has_table_privilege(current_user,'fashionkart.reporting_events','INSERT,UPDATE,DELETE') AS ok FROM pg_roles WHERE rolname=current_user`);
    check(safe.rows[0]?.ok, 503, 'Source reader privileges do not match the restricted connector.');
    return await transaction(async (db) => {
      const {
        rows: [locked],
      } = await db.query(
        'SELECT checkpoint FROM data_sources WHERE workspace_id=$1 AND id=$2 FOR UPDATE',
        [w.id, s.id],
      );
      const { rows } = await reader.query(
        'SELECT sequence,dataset,payload FROM fashionkart.reporting_events WHERE sequence>$1 ORDER BY sequence LIMIT 100',
        [locked.checkpoint],
      );
      let accepted = 0;
      for (const e of rows)
        accepted += await writeRow(
          db,
          w.id,
          s.id,
          e.dataset,
          normalize(e.dataset, e.payload, w.currency),
        );
      const checkpoint = rows.at(-1)?.sequence ?? locked.checkpoint;
      await db.query('UPDATE data_sources SET checkpoint=$3 WHERE workspace_id=$1 AND id=$2', [
        w.id,
        s.id,
        checkpoint,
      ]);
      await recordRun(db, w.id, s.id, 'db sync', accepted, rows.length - accepted);
      return { accepted, duplicates: rows.length - accepted, checkpoint, hasMore: rows.length === 100 };
    });
  } catch (e) {
    await recordRun({ query }, w.id, s.id, 'db sync', 0, 0, [
      { message: 'Restricted source sync failed.' },
    ]);
    throw e instanceof HttpError
      ? e
      : new HttpError(503, 'Restricted source unavailable or mapping invalid.');
  } finally {
    await reader.end().catch(() => {});
  }
}
export function attachConnectors(sources) {
  sources.get(
    '/:sid/keys',
    route(async (req, res) =>
      res.json(
        (
          await query(
            'SELECT id,prefix,created_at,last_used,revoked_at FROM ingestion_keys WHERE workspace_id=$1 AND source_id=$2 ORDER BY created_at DESC LIMIT 20',
            [req.workspace.id, req.source.id],
          )
        ).rows,
      ),
    ),
  );
  sources.post(
    '/:sid/keys',
    writable,
    route(async (req, res) => {
      const key = 'itk_' + randomBytes(32).toString('hex');
      await transaction(async (db) => {
        const args = [req.workspace.id, req.source.id];
        await db.query('SELECT id FROM data_sources WHERE workspace_id=$1 AND id=$2 FOR UPDATE', args);
        await db.query(
          'UPDATE ingestion_keys SET revoked_at=now() WHERE workspace_id=$1 AND source_id=$2 AND revoked_at IS NULL',
          args,
        );
        await db.query(
          'INSERT INTO ingestion_keys(workspace_id,source_id,key_hash,prefix) VALUES($1,$2,$3,$4)',
          [...args, digest(key), key.slice(0, 12)],
        );
        await db.query("INSERT INTO audit_events(workspace_id,action) VALUES($1,'key.rotated')", [
          args[0],
        ]);
      });
      res.status(201).set('Cache-Control', 'no-store').json({ key });
    }),
  );
  sources.delete(
    '/:sid/keys/:keyId',
    writable,
    route(async (req, res) => {
      const r = await query(
        'UPDATE ingestion_keys SET revoked_at=now() WHERE workspace_id=$1 AND source_id=$2 AND id=$3 AND revoked_at IS NULL',
        [req.workspace.id, req.source.id, id.parse(req.params.keyId)],
      );
      check(r.rowCount, 404, 'Active key not found.');
      res.sendStatus(204);
    }),
  );
  sources.post(
    '/:sid/sync',
    writable,
    route(async (req, res) => {
      z.strictObject({}).parse(req.body);
      res.json(await syncSource(req.workspace, req.source));
    }),
  );
}
