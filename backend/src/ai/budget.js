import { z } from 'zod';
import { query, transaction } from '../db/query.js';
import { HttpError, check } from '../http.js';
import { generate } from './provider.js';
const bound = (name, fallback, max) =>
  z.coerce
    .number()
    .int()
    .min(1)
    .max(max)
    .parse(process.env[name] || fallback);
export const limits = () => ({
  daily: bound('AI_MAX_DAILY_GENERATION_CALLS', 10, 1000),
  calls: bound('AI_MAX_CALLS_PER_INVESTIGATION', 4, 6),
  tools: bound('AI_MAX_TOOL_CALLS_PER_INVESTIGATION', 5, 12),
  timeout: bound('AI_TIMEOUT_MS', 90000, 180000),
});
export async function measuredCall(w, purpose, args) {
  const config = limits();
  const usage = await transaction(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(40573002)');
    const {
      rows: [r],
    } = await db.query(
      "SELECT count(*) FILTER(WHERE created_at >= date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')::int used,count(*) FILTER(WHERE status='reserved' AND created_at>now()-interval '4 minutes')::int active FROM ai_usage WHERE created_at>=now()-interval '25 hours'",
    );
    check(r.used < config.daily, 429, 'Application daily AI budget exhausted.');
    check(r.active < 2, 429, 'AI is busy. Retry after the active request.');
    return (
      await db.query('INSERT INTO ai_usage(workspace_id,purpose) VALUES($1,$2) RETURNING id', [
        w,
        purpose,
      ])
    ).rows[0].id;
  });
  const start = Date.now();
  try {
    const result = await generate({
      ...args,
      timeout: Math.min(args.timeout ?? config.timeout, config.timeout),
    });
    await query("UPDATE ai_usage SET status='completed',latency_ms=$2,tokens=$3 WHERE id=$1", [
      usage,
      result.latencyMs,
      result.tokens,
    ]);
    return result;
  } catch (e) {
    await query("UPDATE ai_usage SET status='failed',latency_ms=$2 WHERE id=$1", [
      usage,
      Date.now() - start,
    ]);
    throw e instanceof HttpError ? e : new HttpError(503, 'AI unavailable.');
  }
}
