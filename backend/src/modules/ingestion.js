import { Router } from 'express';
import { z } from 'zod';
import { parse } from 'csv-parse/sync';
import { query, transaction } from '../db/query.js';
import { id, instant, check, route, HttpError } from '../http.js';
import { writable } from './accounts.js';
import { datasets, fashionkart, scenarios, toCsv } from '../../../demo/fashionkart.js';

const short = z.string().trim().min(1).max(120);
const optional = short.nullish();
const integer = z
  .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
  .pipe(z.int().min(0).max(1000000000000));
const common = { external_id: short, occurred_at: instant, updated_at: instant.optional() };
const money = { amount_minor: integer, currency: z.string().regex(/^[A-Z]{3}$/) };
const shape = {
  products: { name: short, category: short },
  orders: { status: z.enum(['placed', 'completed', 'cancelled']), ...money },
  order_items: {
    order_id: short,
    product_id: short,
    quantity: integer.pipe(z.number().min(1).max(1000000)),
  },
  payments: {
    order_id: optional,
    status: z.enum(['captured', 'failed', 'pending']),
    ...money,
    method: short,
    failure_reason: optional,
  },
  refunds: {
    order_id: optional,
    payment_id: optional,
    status: z.enum(['completed', 'pending', 'failed']),
    ...money,
  },
  inventory_events: { product_id: short, quantity: integer.pipe(z.number().max(1000000)) },
  feedback: {
    text: z.string().trim().min(1).max(2000),
    rating: integer.pipe(z.number().min(1).max(5)).nullish(),
    product_id: optional,
    order_id: optional,
    method: optional,
    channel: short,
  },
};
export const dataset = z.enum(datasets);
export function normalize(type, row, currency) {
  const value = z.strictObject({ ...common, ...shape[dataset.parse(type)] }).parse(row);
  check(!value.currency || value.currency === currency, 422, 'Currency differs from workspace.');
  value.updated_at ??= value.occurred_at;
  check(Date.parse(value.updated_at) >= Date.parse(value.occurred_at), 422, 'Update predates event.');
  return value;
}
export async function writeRow(db, w, s, type, row) {
  // Table and column identifiers come only from the closed server schema above.
  const fields = [
    'external_id',
    'occurred_at',
    'updated_at',
    ...Object.keys(shape[dataset.parse(type)]),
  ];
  const columns = ['workspace_id', 'source_id', ...fields];
  const values = [w, s, ...fields.map((k) => row[k] ?? null)];
  const updates = fields
    .slice(1)
    .map((k) => k + '=EXCLUDED.' + k)
    .join(',');
  const sql =
    'INSERT INTO ' +
    type +
    ' (' +
    columns.join(',') +
    ') VALUES (' +
    values.map((_, i) => '$' + (i + 1)).join(',') +
    ') ON CONFLICT(workspace_id,source_id,external_id) DO UPDATE SET ' +
    updates +
    ' WHERE ' +
    type +
    '.updated_at < EXCLUDED.updated_at';
  const changed = (await db.query(sql, values)).rowCount;
  if (!changed) {
    const compare = fields
      .slice(1)
      .map((field, i) => field + ' IS DISTINCT FROM $' + (i + 4))
      .join(' OR ');
    const collision = await db.query(
      'SELECT 1 FROM ' +
        type +
        ' WHERE workspace_id=$1 AND source_id=$2 AND external_id=$3 AND updated_at=$5 AND (' +
        compare +
        ')',
      values,
    );
    check(!collision.rowCount, 409, 'Record ID and revision already contain different values.');
  }
  return changed;
}
const csvInput = z.strictObject({
  dataset,
  csv: z.string().min(1).max(95000),
  mapping: z.record(short, short).optional(),
  statuses: z.record(short, short).optional(),
});
export function preview(input, currency) {
  const { csv, dataset: type, mapping = {}, statuses = {} } = csvInput.parse(input);
  let records;
  try {
    records = parse(csv, { bom: true, skip_empty_lines: true, max_record_size: 5000, to: 1002 });
  } catch {
    throw new HttpError(400, 'Malformed CSV. Check row lengths and quoting.');
  }
  const [headers, ...rows] = records;
  check(
    headers?.length &&
      rows.length &&
      rows.length <= 1000 &&
      headers.length <= 40 &&
      new Set(headers).size === headers.length,
    400,
    'Use unique headers and 1–1000 rows.',
  );
  const fields = { ...common, ...shape[type] };
  for (const [dest, src] of Object.entries(mapping))
    check(Object.hasOwn(fields, dest) && headers.includes(src), 400, 'Invalid column mapping.');
  const errors = [],
    valid = [];
  rows.forEach((cells, i) => {
    const row = Object.create(null);
    for (const key of Object.keys(fields)) {
      const index = headers.indexOf(Object.hasOwn(mapping, key) ? mapping[key] : key);
      if (index >= 0 && cells[index] !== '') row[key] = cells[index];
    }
    if (row.status && Object.hasOwn(statuses, row.status)) row.status = statuses[row.status];
    try {
      valid.push(normalize(type, row, currency));
    } catch (e) {
      errors.push({
        row: i + 2,
        message:
          e instanceof z.ZodError
            ? 'Invalid ' + e.issues.map((v) => v.path.join('.')).join(', ')
            : e.message,
      });
    }
  });
  return { headers, fields: Object.keys(fields), total: rows.length, valid, errors };
}
export async function recordRun(db, w, s, method, accepted, duplicates, errors = []) {
  await db.query(
    'INSERT INTO ingestion_runs(workspace_id,source_id,method,status,accepted,duplicates,errors) VALUES($1,$2,$3,$4,$5,$6,$7)',
    [
      w,
      s,
      method,
      errors.length ? 'rejected' : 'completed',
      accepted,
      duplicates,
      JSON.stringify(errors.slice(0, 25)),
    ],
  );
  if (!errors.length)
    await db.query('UPDATE data_sources SET last_sync=now() WHERE workspace_id=$1 AND id=$2', [w, s]);
}
export const sources = Router({ mergeParams: true });
async function scenarioSource(db, w, scenario) {
  check(w.currency === 'INR', 422, 'FashionKart requires an INR workspace.');
  const {
    rows: [src],
  } = await db.query(
    'INSERT INTO data_sources(workspace_id,name,synthetic) VALUES($1,$2,true) ON CONFLICT(workspace_id,name) DO UPDATE SET name=EXCLUDED.name WHERE data_sources.synthetic RETURNING *',
    [w.id, 'FashionKart · ' + scenario],
  );
  check(src, 409, 'Source name already exists.');
  return src;
}
sources.post(
  '/fashionkart',
  writable,
  route(async (req, res) => {
    z.strictObject({}).parse(req.body);
    res.json(await scenarioSource({ query }, req.workspace, 'payment-spike'));
  }),
);
sources.get(
  '/',
  route(async (req, res) =>
    res.json(
      (await query('SELECT * FROM data_sources WHERE workspace_id=$1 ORDER BY name', [req.workspace.id]))
        .rows,
    ),
  ),
);
sources.post(
  '/',
  writable,
  route(async (req, res) => {
    const { name } = z.strictObject({ name: short }).parse(req.body);
    const { rows } = await query(
      'INSERT INTO data_sources(workspace_id,name) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING *',
      [req.workspace.id, name],
    );
    check(rows.length, 409, 'Source name already exists.');
    res.status(201).json(rows[0]);
  }),
);
sources.use('/:sid', (req, res, next) =>
  route(async () => {
    const {
      rows: [source],
    } = await query('SELECT * FROM data_sources WHERE workspace_id=$1 AND id=$2', [
      req.workspace.id,
      id.parse(req.params.sid),
    ]);
    check(source, 404, 'Source not found.');
    req.source = source;
    next();
  })(req, res, next),
);
sources.get(
  '/:sid/history',
  route(async (req, res) =>
    res.json(
      (
        await query(
          'SELECT * FROM ingestion_runs WHERE workspace_id=$1 AND source_id=$2 ORDER BY created_at DESC LIMIT 50',
          [req.workspace.id, req.source.id],
        )
      ).rows,
    ),
  ),
);
sources.delete(
  '/:sid',
  writable,
  route(async (req, res) => {
    const { confirmName } = z.strictObject({ confirmName: short }).parse(req.body);
    check(confirmName === req.source.name, 400, 'Confirm the exact source name.');
    await transaction(async (db) => {
      await db.query('DELETE FROM data_sources WHERE workspace_id=$1 AND id=$2', [
        req.workspace.id,
        req.source.id,
      ]);
      await db.query("INSERT INTO audit_events(workspace_id,action) VALUES($1,'source.deleted')", [
        req.workspace.id,
      ]);
    });
    res.sendStatus(204);
  }),
);
sources.post(
  '/:sid/csv/preview',
  writable,
  route(async (req, res) => {
    const { valid, ...rest } = preview(req.body, req.workspace.currency);
    res.json({ ...rest, preview: valid.slice(0, 8) });
  }),
);
export async function importCsv(w, s, input) {
  const { valid, errors, total } = preview(input, w.currency);
  if (errors.length) {
    await recordRun({ query }, w.id, s, 'csv', 0, 0, errors);
    throw new HttpError(422, 'Entire file rejected. Preview row errors.');
  }
  try {
    return await transaction(async (db) => {
      let accepted = 0;
      for (const row of valid) accepted += await writeRow(db, w.id, s, input.dataset, row);
      await recordRun(db, w.id, s, 'csv', accepted, total - accepted);
      return { accepted, duplicates: total - accepted };
    });
  } catch (e) {
    await recordRun({ query }, w.id, s, 'csv', 0, 0, [
      { message: 'Import rolled back. Check referenced records.' },
    ]);
    throw e;
  }
}
sources.post(
  '/:sid/csv/import',
  writable,
  route(async (req, res) => res.json(await importCsv(req.workspace, req.source.id, req.body))),
);
export async function seedScenario(w, scenario) {
  check(w.currency === 'INR', 422, 'FashionKart requires an INR workspace.');
  const records = fashionkart(z.enum(scenarios).parse(scenario));
  return transaction(async (db) => {
    const src = await scenarioSource(db, w, scenario);
    let accepted = 0,
      total = 0;
    for (const type of datasets) {
      if (!records[type].length) continue;
      const { valid, errors } = preview({ dataset: type, csv: toCsv(records[type]) }, w.currency);
      check(!errors.length, 422, 'Fixture validation failed.');
      for (const row of valid) {
        accepted += await writeRow(db, w.id, src.id, type, row);
        total++;
      }
    }
    await recordRun(db, w.id, src.id, 'synthetic CSV', accepted, total - accepted);
    return { source: src, accepted, duplicates: total - accepted };
  });
}
