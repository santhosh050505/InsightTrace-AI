import { Dialog } from './Dialog.jsx';
import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Empty, Label, Panel, Result, fmtDate, human, useAction, useData } from './Common.jsx';
import { params } from '../services/api.js';
export const metricName = (k) =>
  ({
    revenue_minor: 'Collected revenue',
    failure_rate: 'Payment failure rate',
    refunds: 'Completed refunds',
    refund_minor: 'Refund amount',
    successful_orders: 'Successful orders',
    inventory_units: 'Observed stock units',
  })[k] || human(k).replace(/^./, (letter) => letter.toUpperCase());
const money = (v, c) =>
  v == null
    ? '—'
    : new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency: c,
        maximumFractionDigits: 2,
      }).format(Number(v) / 100);
const pct = (v) => (v == null ? '—' : (v * 100).toFixed(1) + '%');
function format(k, v, c) {
  return k.endsWith('_minor') ? money(v, c) : k.endsWith('_rate') ? pct(v) : (v ?? '—');
}
export function Range({ value, set }) {
  function change(key, v) {
    set({ ...value, [key]: v });
  }
  return (
    <div className="filters">
      <Label name="Comparison">
        <select value={value.period} onChange={(e) => change('period', e.target.value)}>
          {['day', 'week', 'month', 'custom'].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </Label>
      {value.period === 'custom' ? (
        <>
          <Label name="From">
            <input
              type="date"
              value={value.from || ''}
              onChange={(e) => change('from', e.target.value)}
            />
          </Label>
          <Label name="Until (exclusive)">
            <input type="date" value={value.to || ''} onChange={(e) => change('to', e.target.value)} />
          </Label>
        </>
      ) : (
        <Label name="Date in period">
          <input type="date" value={value.date || ''} onChange={(e) => change('date', e.target.value)} />
        </Label>
      )}
    </div>
  );
}
export function IncidentList({ items, investigate, busy, currency, timezone }) {
  const [detail, setDetail] = useState(null);
  return items.length ? (
    <div className="list">
      {items.map((i) => (
        <article key={i.id}>
          <div>
            <span className={`pill severity-${i.details.severity}`}>{i.details.severity}</span>
            <h3>{metricName(i.metric)}</h3>
            <small>
              {fmtDate(i.current_from, timezone)} · {pct(i.details.change)} change
            </small>
          </div>
          <div className="row-actions">
            <button className="link" onClick={() => setDetail(i)}>
              Incident details
            </button>
            <button className="secondary" disabled={busy} onClick={() => investigate(i.id)}>
              Investigate →
            </button>
          </div>
        </article>
      ))}
      {detail && (
        <Dialog
          drawer
          title={metricName(detail.metric)}
          description="Recorded numerical anomaly"
          onClose={() => setDetail(null)}
        >
          <dl>
            {Object.entries({
              Severity: detail.details.severity,
              Detected: fmtDate(detail.detected_at, timezone),
              Current: format(detail.metric, detail.details.current, currency),
              Baseline: format(detail.metric, detail.details.baseline, currency),
              Change: pct(detail.details.change),
              Threshold: pct(detail.details.threshold),
              'Current window':
                fmtDate(detail.current_from, timezone) + ' – ' + fmtDate(detail.current_to, timezone),
              'Baseline window':
                fmtDate(detail.baseline_from, timezone) + ' – ' + fmtDate(detail.baseline_to, timezone),
            }).map(([key, value]) => (
              <div className="detail-row" key={key}>
                <dt>{key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <button
            disabled={busy}
            onClick={() => {
              setDetail(null);
              investigate(detail.id);
            }}
          >
            Investigate incident
          </button>
        </Dialog>
      )}
    </div>
  ) : (
    <Empty>No incidents recorded for this selection.</Empty>
  );
}
export function Analytics({ api, scope, range, setRange, kind, investigate, demo, currency, timezone }) {
  const [rev, bump] = useState(0),
    action = useAction();
  const p = Object.fromEntries(
    Object.entries({ ...range, ...scope }).filter(([, v]) => v !== '' && v != null),
  );
  const incomplete = range.period === 'custom' && (!range.from || !range.to || range.from >= range.to);
  const r = useData(
    () => (kind === 'Incidents' || incomplete ? Promise.resolve(null) : api('/metrics?' + params(p))),
    [api, kind, params(p), rev, incomplete],
  );
  const incidents = useData(() => api('/anomalies?' + params(scope)), [api, params(scope), rev]);
  return (
    <>
      <Range value={range} set={setRange} />
      {incomplete && <p className="message">Choose a start date and a later exclusive end date.</p>}
      {!incomplete && kind !== 'Incidents' && (
        <Result state={r}>
          {(m) =>
            m && (
              <>
                <p className="muted">
                  Current {fmtDate(m.range.current_from, m.timezone)} –{' '}
                  {fmtDate(m.range.current_to, m.timezone)} · {m.timezone}
                  <br />
                  Baseline {fmtDate(m.range.baseline_from, m.timezone)} –{' '}
                  {fmtDate(m.range.baseline_to, m.timezone)}
                </p>
                <div className="kpis">
                  {['revenue_minor', 'successful_orders', 'failure_rate', 'refund_minor'].map((k) => (
                    <section key={k}>
                      <small>{metricName(k)}</small>
                      <b>{format(k, m.current[k], m.currency)}</b>
                      <span>Prior {format(k, m.baseline[k], m.currency)}</span>
                      {m.current[k] != null && Number(m.baseline[k]) > 0 && (
                        <small className="comparison">
                          {new Intl.NumberFormat(undefined, {
                            style: 'percent',
                            signDisplay: 'exceptZero',
                            maximumFractionDigits: 1,
                          }).format(
                            (Number(m.current[k]) - Number(m.baseline[k])) / Number(m.baseline[k]),
                          )}{' '}
                          vs prior
                        </small>
                      )}
                    </section>
                  ))}
                </div>
                <div className="columns">
                  <Panel title="Payment performance">
                    {m.current.payment_attempts || m.baseline.payment_attempts ? (
                      <div className="chart">
                        <ResponsiveContainer width="100%" height={230}>
                          <BarChart
                            data={['previous', 'current'].map((period, i) => ({
                              period,
                              Captured: [m.baseline, m.current][i].captures,
                              Failed: [m.baseline, m.current][i].failures,
                            }))}
                          >
                            <CartesianGrid strokeDasharray="3 3" vertical={false} />
                            <XAxis dataKey="period" />
                            <YAxis allowDecimals={false} />
                            <Tooltip />
                            <Legend />
                            <Bar
                              isAnimationActive={false}
                              maxBarSize={68}
                              radius={[4, 4, 0, 0]}
                              dataKey="Captured"
                              fill="#465fc2"
                            />
                            <Bar
                              isAnimationActive={false}
                              maxBarSize={68}
                              radius={[4, 4, 0, 0]}
                              dataKey="Failed"
                              fill="#b47436"
                            />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    ) : (
                      <Empty>No payment records in these periods.</Empty>
                    )}
                  </Panel>
                  <Panel title="Data coverage">
                    <dl>
                      <dt>Observed days</dt>
                      <dd>{m.current.observed_days}</dd>
                      <dt>Last business event</dt>
                      <dd>{fmtDate(m.current.last_record, m.timezone)}</dd>
                      <dt>Reviews received</dt>
                      <dd>{m.current.observed_reviews ?? '—'}</dd>
                      <dt>Coverage basis</dt>
                      <dd>{m.current.coverage}</dd>
                    </dl>
                  </Panel>
                </div>
                {kind === 'Analytics' && (m.current.methods || m.baseline.methods) && (
                  <Panel title="Payment methods">
                    <table>
                      <thead>
                        <tr>
                          <th>Method</th>
                          <th>Prior captures</th>
                          <th>Current captures</th>
                          <th>Prior failures</th>
                          <th>Current failures</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Array.from(
                          new Set(
                            [...(m.baseline.methods || []), ...(m.current.methods || [])].map(
                              (row) => row.method,
                            ),
                          ),
                        )
                          .sort()
                          .map((method) => {
                            const before = m.baseline.methods?.find((row) => row.method === method),
                              after = m.current.methods?.find((row) => row.method === method);
                            return (
                              <tr key={method}>
                                <td>{method}</td>
                                <td>{before?.captured ?? '—'}</td>
                                <td>{after?.captured ?? '—'}</td>
                                <td>{before?.failed ?? '—'}</td>
                                <td>{after?.failed ?? '—'}</td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </Panel>
                )}
                {kind === 'Analytics' && (
                  <Panel title="Period comparison">
                    <table>
                      <thead>
                        <tr>
                          <th>Metric</th>
                          <th>Prior</th>
                          <th>Current</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[
                          'orders',
                          'successful_orders',
                          'cancellations',
                          'payment_attempts',
                          'captures',
                          'failures',
                          'success_rate',
                          'refunds',
                          'refund_minor',
                          'inventory_units',
                          'inventory_products',
                        ].map((k) => (
                          <tr key={k}>
                            <td>{metricName(k)}</td>
                            <td>{format(k, m.baseline[k], m.currency)}</td>
                            <td>{format(k, m.current[k], m.currency)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </Panel>
                )}
              </>
            )
          }
        </Result>
      )}
      <Panel
        title="Incident history"
        action={
          !demo && (
            <button
              className="secondary"
              disabled={action.busy || incomplete}
              onClick={() =>
                action.run(async () => {
                  const list = await api('/anomalies/detect', 'POST', p);
                  bump(rev + 1);
                  return list.length + ' incident(s) meet the thresholds.';
                })
              }
            >
              Check this period
            </button>
          )
        }
      >
        <Result state={incidents}>
          {(items) => (
            <IncidentList
              items={items}
              investigate={(id) => action.run(() => investigate(id))}
              currency={currency}
              timezone={timezone}
              busy={action.busy}
            />
          )}
        </Result>
        {action.feedback}
      </Panel>
    </>
  );
}
