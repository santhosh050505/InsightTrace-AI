import { z } from 'zod';
import { query } from '../db/query.js';
import { comparison } from '../modules/metrics.js';
import { findFeedback } from '../modules/feedback.js';

export const toolNames = [
  'getRevenueComparison',
  'getOrderStatistics',
  'getPaymentMethodBreakdown',
  'getPaymentFailureReasons',
  'getRefundStatistics',
  'getInventoryAvailability',
  'getDataCoverage',
  'searchCustomerFeedback',
  'getFeedbackIssueStatistics',
  'findSimilarInvestigations',
];
export const queryWords = (metric) =>
  ({
    revenue_minor: 'payment OR timeout OR deducted',
    failure_rate: 'payment OR timeout OR deducted',
    refunds: 'size OR refund',
    inventory_units: 'stock OR availability',
  })[metric] || 'order';
export const toolChoice = z.strictObject({ tool: z.enum(toolNames), query: z.string().max(120) });
export async function reportSearch(w, q, { source, from, to, product, category } = {}) {
  const { rows } = await query(
    `SELECT i.id,left(coalesce(hit.snippet,i.report->>'summary'),500) AS excerpt,i.created_at,ts_rank(i.report_document,business_search($2)) score
 FROM investigations i JOIN anomalies a ON a.id=i.anomaly_id AND a.workspace_id=i.workspace_id
 LEFT JOIN LATERAL (
   SELECT snippet FROM (
     SELECT i.report->>'summary' AS snippet
     UNION ALL SELECT f->>'claim' FROM jsonb_array_elements(i.report->'findings') f
     UNION ALL SELECT h->>'claim' FROM jsonb_array_elements(i.report->'hypotheses') h
     UNION ALL SELECT jsonb_array_elements_text(i.report->'recommendedActions')
     UNION ALL SELECT jsonb_array_elements_text(i.report->'limitations')
   ) parts WHERE to_tsvector('english',snippet) @@ business_search($2)
   ORDER BY ts_rank(to_tsvector('english',snippet),business_search($2)) DESC,length(snippet) LIMIT 1
 ) hit ON true
 WHERE i.workspace_id=$1 AND i.status='completed' AND i.report_document @@ business_search($2)
 AND ($3::uuid IS NULL OR a.source_id=$3) AND ($4::timestamptz IS NULL OR a.current_to>$4) AND ($5::timestamptz IS NULL OR a.current_from<$5)
 AND ($6::text IS NULL OR EXISTS (SELECT 1 FROM investigation_steps s,jsonb_array_elements(s.entries) e WHERE s.investigation_id=i.id AND e->'record'->>'product_id'=$6))
 AND ($7::text IS NULL OR EXISTS (SELECT 1 FROM investigation_steps s,jsonb_array_elements(s.entries) e WHERE s.investigation_id=i.id AND (e->'record'->'aspects') ? $7))
 ORDER BY score DESC,i.created_at DESC LIMIT 5`,
    [w, q, source ?? null, from ?? null, to ?? null, product ?? null, category ?? null],
  );
  return rows;
}
async function complaints(w, a, start, end, terms) {
  const { rows } = await query(
    `SELECT count(*)::int reviews,count(*) FILTER(WHERE f.document @@ business_search($5))::int related,
 count(*) FILTER(WHERE f.document @@ business_search($5) AND (f.rating<=2 OR a.sentiment='negative'))::int complaints,
 count(*) FILTER(WHERE f.document @@ business_search($5) AND f.rating IS NULL AND a.sentiment IS NULL)::int unassessed_matches,
 count(*) FILTER(WHERE f.document @@ business_search($5) AND EXISTS(SELECT 1 FROM payments p WHERE p.workspace_id=f.workspace_id AND p.source_id=f.source_id AND p.order_id=f.order_id AND p.status='failed' AND p.occurred_at >= $3 AND p.occurred_at < $4 AND (f.method IS NULL OR p.method=f.method)))::int linked_failures,
 count(*) FILTER(WHERE f.document @@ business_search($5) AND EXISTS(SELECT 1 FROM order_items i WHERE i.workspace_id=f.workspace_id AND i.source_id=f.source_id AND i.order_id=f.order_id AND i.product_id=f.product_id))::int linked_products,
 count(*) FILTER(WHERE f.document @@ business_search($5) AND EXISTS(SELECT 1 FROM refunds r WHERE r.workspace_id=f.workspace_id AND r.source_id=f.source_id AND r.order_id=f.order_id AND r.status='completed' AND r.occurred_at >= $3 AND r.occurred_at < $4))::int linked_refunds,
 count(*) FILTER(WHERE f.document @@ business_search($5) AND f.order_id IS NOT NULL)::int linked_orders
 FROM feedback f LEFT JOIN feedback_analysis a ON a.workspace_id=f.workspace_id AND a.source_id=f.source_id AND a.external_id=f.external_id AND a.content_hash=encode(sha256(convert_to(f.text,'UTF8')),'hex')
 WHERE f.workspace_id=$1 AND ($2::uuid IS NULL OR f.source_id=$2) AND f.occurred_at >= $3 AND f.occurred_at < $4`,
    [w, a.source_id, start, end, terms],
  );
  const r = rows[0];
  return {
    ...r,
    rate: r.reviews ? r.related / r.reviews : null,
    complaint_rate: r.reviews ? r.complaints / r.reviews : null,
  };
}
export async function evidenceTool(w, anomaly, proposal) {
  const { tool, query: q } = toolChoice.parse(proposal);
  const terms = q.trim() || queryWords(anomaly.metric);
  if (tool === 'getFeedbackIssueStatistics') {
    const baseline = await complaints(w.id, anomaly, anomaly.baseline_from, anomaly.baseline_to, terms);
    const current = await complaints(w.id, anomaly, anomaly.current_from, anomaly.current_to, terms);
    return [
      {
        label: 'Reviews matching ' + terms,
        baseline,
        current,
        statement: `Matching reviews: ${baseline.related} of ${baseline.reviews} previously and ${current.related} of ${current.reviews} currently. ${current.linked_failures} current matches reference a failed payment on the same order.`,
      },
    ];
  }
  if (tool === 'searchCustomerFeedback') {
    const rows = await findFeedback(
      w.id,
      {
        source: anomaly.source_id ?? undefined,
        from: new Date(anomaly.current_from).toISOString(),
        to: new Date(anomaly.current_to).toISOString(),
        q: terms,
      },
      5,
    );
    return rows.map(({ text, ...r }) => ({
      label: 'Customer review',
      record: { ...r, text: text.slice(0, 320) },
      statement: 'Customer review ' + r.external_id + ' reads “' + text.slice(0, 220) + '”.',
    }));
  }
  if (tool === 'findSimilarInvestigations')
    return (await reportSearch(w.id, terms, { source: anomaly.source_id })).map((r) => ({
      label: 'Historical report',
      record: r,
      statement: 'Earlier report: ' + r.excerpt.slice(0, 350),
    }));
  const { current, baseline } = await comparison(w, anomaly);
  const fields = {
    getRevenueComparison: ['revenue_minor'],
    getOrderStatistics: ['orders', 'successful_orders', 'cancellations'],
    getPaymentMethodBreakdown: ['methods', 'failure_rate'],
    getPaymentFailureReasons: ['failure_reasons'],
    getRefundStatistics: ['refunds', 'refund_minor'],
    getInventoryAvailability: ['inventory_units', 'inventory_products'],
    getDataCoverage: ['coverage', 'first_record', 'last_record', 'observed_days'],
  }[tool];
  function display(key, value) {
    if (value == null) return 'unavailable';
    if (key.endsWith('_minor')) {
      const n = BigInt(value);
      return (
        w.currency + ' ' + (n / 100n).toLocaleString('en-IN') + '.' + String(n % 100n).padStart(2, '0')
      );
    }
    if (key.endsWith('_rate')) return (100 * value).toFixed(1) + '%';
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  }
  return fields.map((key) => ({
    label: key,
    baseline: baseline[key],
    current: current[key],
    statement:
      (key === 'revenue_minor' ? 'Collected revenue' : key.replaceAll('_', ' ')) +
      ': ' +
      display(key, baseline[key]) +
      ' previously, ' +
      display(key, current[key]) +
      ' currently.',
  }));
}
