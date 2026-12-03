import { Router } from 'express';
import { z } from 'zod';
import { query, transaction } from '../db/query.js';
import { id, route, check } from '../http.js';
import { writable } from './accounts.js';

const periodInput = z.strictObject({
  period: z.enum(['day', 'week', 'month', 'custom']).default('day'),
  date: z.iso.date().optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  source: id.optional(),
});
export async function periods(w, input, asOf = null) {
  const p = periodInput.parse(input);
  if (p.period === 'custom')
    check(
      p.from && p.to && p.from < p.to && Date.parse(p.to) - Date.parse(p.from) <= 366 * 86400000,
      400,
      'Custom ranges require 1–366 days and an exclusive end date.',
    );
  if (p.source)
    check(
      (await query('SELECT 1 FROM data_sources WHERE workspace_id=$1 AND id=$2', [w.id, p.source]))
        .rowCount,
      404,
      'Source not found.',
    );
  const {
    rows: [r],
  } = await query(
    `
    WITH anchor AS (SELECT coalesce($2::date,(coalesce($6::timestamptz,now()) AT TIME ZONE $1)::date)::timestamp AS d),
    bounds AS (SELECT CASE WHEN $3='custom' THEN $4::date::timestamp ELSE date_trunc($3,d) END AS a,
      CASE $3 WHEN 'month' THEN interval '1 month' WHEN 'week' THEN interval '1 week' WHEN 'custom' THEN ($5::date-$4::date)*interval '1 day' ELSE interval '1 day' END AS step FROM anchor),
    windows AS (SELECT a,a-step AS b,least(a+step,coalesce($6::timestamptz,now()) AT TIME ZONE $1) AS e, a+step AS full_end FROM bounds)
    SELECT a AT TIME ZONE $1 AS current_from,least(full_end AT TIME ZONE $1,coalesce($6::timestamptz,now())) AS current_to,b AT TIME ZONE $1 AS baseline_from,
    (CASE WHEN e=full_end THEN a ELSE least(a,b+(e-a)) END) AT TIME ZONE $1 AS baseline_to, full_end AT TIME ZONE $1 AS period_end FROM windows`,
    [w.timezone, p.date ?? null, p.period, p.from ?? null, p.to ?? null, asOf],
  );
  check(r.current_to > r.current_from, 400, 'The selected range starts in the future.');
  return { ...r, source_id: p.source ?? null };
}
export async function summary(w, source, start, end, timezone = 'UTC') {
  const values = [w, source, start, end];
  const filter =
    'workspace_id=$1 AND ($2::uuid IS NULL OR source_id=$2) AND occurred_at >= $3 AND occurred_at < $4';
  const {
    rows: [r],
  } = await query(
    `WITH p AS (SELECT * FROM payments WHERE ${filter}),
    o AS (SELECT * FROM orders WHERE ${filter}),r AS (SELECT * FROM refunds WHERE ${filter}),
    i AS (SELECT DISTINCT ON(source_id,product_id) * FROM inventory_events WHERE ${filter} ORDER BY source_id,product_id,occurred_at DESC,updated_at DESC,external_id DESC),
    times AS (SELECT occurred_at FROM p UNION ALL SELECT occurred_at FROM o UNION ALL SELECT occurred_at FROM r UNION ALL SELECT occurred_at FROM i)
    SELECT (SELECT count(*)::int FROM p) payment_attempts,(SELECT count(*)::int FROM p WHERE status='captured') captures,
      (SELECT count(*)::int FROM p WHERE status='failed') failures,
      (SELECT CASE WHEN count(*)>0 THEN coalesce(sum(amount_minor) FILTER (WHERE status='captured'),0)::text END FROM p) revenue_minor,
      (SELECT CASE WHEN count(*) FILTER(WHERE status='captured' AND order_id IS NULL)>0 THEN NULL ELSE count(DISTINCT(source_id,order_id)) FILTER(WHERE order_id IS NOT NULL AND status='captured')::int END FROM p) successful_orders,
      (SELECT count(*)::int FROM o) orders,(SELECT count(*)::int FROM o WHERE status='cancelled') cancellations,
      (SELECT count(*)::int FROM r) refund_records,(SELECT count(*)::int FROM r WHERE status='completed') refunds,
      (SELECT CASE WHEN count(*)>0 THEN coalesce(sum(amount_minor) FILTER(WHERE status='completed'),0)::text END FROM r) refund_minor,
      (SELECT sum(quantity)::text FROM i) inventory_units,(SELECT count(*)::int FROM i) inventory_products,
      (SELECT md5(string_agg(source_id::text || ':' || product_id,',' ORDER BY source_id,product_id)) FROM i) inventory_scope,
      (SELECT count(*)::int FROM feedback WHERE ${filter}) observed_reviews,
      (SELECT min(occurred_at) FROM times) first_record,(SELECT max(occurred_at) FROM times) last_record,
      (SELECT count(DISTINCT (occurred_at AT TIME ZONE $5)::date)::int FROM times) observed_days,
      (SELECT jsonb_agg(m ORDER BY method) FROM (SELECT method,count(*)::int attempts,count(*) FILTER(WHERE status='captured')::int captured,count(*) FILTER(WHERE status='failed')::int failed FROM p GROUP BY method) m) methods,
      (SELECT jsonb_agg(reason) FROM (SELECT failure_reason,count(*)::int events FROM p WHERE status='failed' GROUP BY failure_reason ORDER BY count(*) DESC LIMIT 12) reason) failure_reasons`,
    [...values, timezone],
  );
  r.failure_rate = r.payment_attempts ? r.failures / r.payment_attempts : null;
  r.success_rate = r.payment_attempts ? r.captures / r.payment_attempts : null;
  r.coverage = r.last_record ? 'observed records only' : 'no observations';
  if (!r.orders) {
    r.orders = null;
    r.cancellations = null;
  }
  if (!r.refund_records) r.refunds = null;
  if (!r.payment_attempts) {
    r.payment_attempts = null;
    r.successful_orders = null;
    r.captures = null;
    r.failures = null;
  }
  return r;
}
export async function comparison(w, range) {
  const current = await summary(w.id, range.source_id, range.current_from, range.current_to, w.timezone);
  const baseline = await summary(
    w.id,
    range.source_id,
    range.baseline_from,
    range.baseline_to,
    w.timezone,
  );
  return { range, timezone: w.timezone, currency: w.currency, current, baseline };
}
export function detect(w, current, baseline) {
  const rules = [
    ['revenue_minor', 'payment_attempts', -1],
    ['failure_rate', 'payment_attempts', 1],
    ['refunds', 'orders', 1],
    ['inventory_units', 'inventory_units', -1],
  ];
  return rules.flatMap(([metric, sample, direction]) => {
    if (metric === 'inventory_units' && current.inventory_scope !== baseline.inventory_scope) return [];
    const a = Number(current[metric]),
      b = Number(baseline[metric]);
    if (
      current[metric] == null ||
      baseline[metric] == null ||
      !b ||
      Number(baseline[sample]) < w.min_sample ||
      (metric !== 'inventory_units' && Number(current[sample]) < w.min_sample)
    )
      return [];
    const change = (a - b) / b;
    return change * direction >= Number(w.threshold)
      ? [
          {
            metric,
            baseline: baseline[metric],
            current: current[metric],
            change,
            threshold: Number(w.threshold),
            severity: Math.abs(change) >= 0.5 ? 'high' : 'moderate',
          },
        ]
      : [];
  });
}
export const analytics = Router({ mergeParams: true });
analytics.get(
  '/metrics',
  route(async (req, res) =>
    res.json(await comparison(req.workspace, await periods(req.workspace, req.query))),
  ),
);
export async function detectPeriod(w, input) {
  const range = await periods(w, input);
  const { current, baseline } = await comparison(w, range);
  const incidents = await transaction(async (db) => {
    const result = [];
    for (const detail of detect(w, current, baseline)) {
      const {
        rows: [incident],
      } = await db.query(
        `INSERT INTO anomalies(workspace_id,source_id,metric,current_from,current_to,baseline_from,baseline_to,details,period_end)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(workspace_id,source_id,metric,current_from,period_end,baseline_from) DO UPDATE SET details=EXCLUDED.details,current_to=EXCLUDED.current_to,baseline_to=EXCLUDED.baseline_to RETURNING *`,
        [
          w.id,
          range.source_id,
          detail.metric,
          range.current_from,
          range.current_to,
          range.baseline_from,
          range.baseline_to,
          detail,
          range.period_end,
        ],
      );
      result.push(incident);
    }
    return result;
  });
  return incidents;
}
analytics.post(
  '/anomalies/detect',
  writable,
  route(async (req, res) => res.json(await detectPeriod(req.workspace, req.body))),
);
analytics.get(
  '/anomalies',
  route(async (req, res) =>
    res.json(
      (
        await query(
          'SELECT * FROM anomalies WHERE workspace_id=$1 AND ($2::uuid IS NULL OR source_id=$2) ORDER BY detected_at DESC,id LIMIT 100',
          [req.workspace.id, id.optional().parse(req.query.source) ?? null],
        )
      ).rows,
    ),
  ),
);
