import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { ReportChart } from './ReportChart.jsx';
import { useEffect, useState } from 'react';
import { Empty, Panel, Result, fmtDate, human, useAction, useData } from './Common.jsx';
import { metricName } from './Analytics.jsx';
export function Reports({ api, job, start }) {
  const [query, setQuery] = useSearchParams();
  const { wid } = useParams();
  const location = useLocation();
  const historyPath = '/workspaces/' + wid + '/reports';
  const search = (query.get('q') || '').slice(0, 120);
  const page = Math.max(1, Math.min(10000, Number.parseInt(query.get('page'), 10) || 1));
  const setPage = (next) => setQuery(next > 1 ? { page: String(next) } : {});
  const [attempt, retry] = useState(0),
    a = useAction();
  const history = useData(async () => {
    if (job) return [];
    if (search) return (await api('/search?q=' + encodeURIComponent(search))).reports;
    return api('/investigations?page=' + page);
  }, [api, page, job, search]);
  const [detail, setDetail] = useState({});
  useEffect(() => {
    if (!job) {
      setDetail({});
      return;
    }
    let active = true,
      timer;
    const deadline = Date.now() + 13 * 60 * 1000;
    setDetail({ loading: true });
    async function poll() {
      try {
        const data = await api('/investigations/' + job);
        if (!active) return;
        setDetail({ data });
        if (data.status === 'running') {
          if (Date.now() < deadline) timer = setTimeout(poll, 2500);
          else setDetail({ error: 'Automatic refresh paused. Retry to check the saved status.' });
        }
      } catch (e) {
        if (active) setDetail({ error: e.message });
      }
    }
    queueMicrotask(() => {
      if (active) poll();
    });
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [api, job, attempt]);
  if (job)
    return (
      <>
        <Link className="back-link" to={historyPath + location.search}>
          ← Report history
        </Link>
        <Result
          state={
            detail.data || detail.error
              ? { ...detail, retry: () => retry((n) => n + 1) }
              : { loading: true }
          }
        >
          {(r) => (
            <>
              <Panel
                title={r.report ? metricName(r.report.metric) : 'Investigation progress'}
                action={<span className="pill">{r.status || 'completed'}</span>}
              >
                <small>
                  {r.provider} / {r.model} · {r.calls} calls · {r.tokens} tokens ·{' '}
                  {fmtDate(r.created_at)}
                </small>
                {r.status === 'running' && (
                  <p role="status">Collecting evidence and validating the report…</p>
                )}
                {r.error && <p className="error">{r.error}</p>}
                {r.report && (
                  <>
                    <p className="summary">{r.report.summary}</p>
                    <p className="muted">Data cutoff {fmtDate(r.data_cutoff)}</p>
                    <ReportChart report={r.report} />
                    <h3>Observed findings</h3>
                    <ul>
                      {r.report.findings.map((f, i) => (
                        <li key={i}>
                          {f.claim}{' '}
                          {f.evidenceIds.map((id) => (
                            <button
                              className="link"
                              key={id}
                              onClick={() =>
                                document.getElementById('e-' + id)?.scrollIntoView({ block: 'center' })
                              }
                            >
                              {id}
                            </button>
                          ))}
                        </li>
                      ))}
                    </ul>
                    <h3>Possible explanations</h3>
                    {r.report.hypotheses.length ? (
                      r.report.hypotheses.map((h, i) => (
                        <p key={i}>
                          {h.claim} {h.evidenceIds.join(', ')} · {h.missingEvidence.join(' ')}
                        </p>
                      ))
                    ) : (
                      <p>Insufficient evidence for a hypothesis.</p>
                    )}
                    <h3>Recommended next steps</h3>
                    <ul>
                      {r.report.recommendedActions.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                    <h3>Limitations</h3>
                    <ul>
                      {r.report.limitations.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  </>
                )}
                {r.status !== 'running' && (
                  <button
                    className="secondary"
                    disabled={a.busy}
                    onClick={() => a.run(() => start(r.anomaly_id))}
                  >
                    Generate a new investigation
                  </button>
                )}
                {a.feedback}
              </Panel>
              <Panel title="Evidence and execution trace">
                {r.steps.length ? (
                  r.steps.map((s) => (
                    <section key={s.sequence} className="review">
                      <h3>
                        {s.sequence}. {human(s.tool)}
                      </h3>
                      {s.entries.length ? (
                        s.entries.map((e) => (
                          <div className="observation" id={'e-' + e.id} key={e.id}>
                            <b>{e.id}</b> · {e.statement}
                            {e.record?.source_id && (
                              <small className="block">
                                Source {e.record.source_id} · {fmtDate(e.record.occurred_at)}
                              </small>
                            )}
                            {e.tool === 'getFeedbackIssueStatistics' && e.current && (
                              <details>
                                <summary>Complaint counts and links</summary>
                                <table>
                                  <thead>
                                    <tr>
                                      <th>Signal</th>
                                      <th>Baseline</th>
                                      <th>Current</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {[
                                      'reviews',
                                      'related',
                                      'complaints',
                                      'unassessed_matches',
                                      'linked_orders',
                                      'linked_products',
                                      'linked_failures',
                                      'linked_refunds',
                                    ].map((k) => (
                                      <tr key={k}>
                                        <td>{human(k)}</td>
                                        <td>{e.baseline?.[k] ?? '—'}</td>
                                        <td>{e.current[k] ?? '—'}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </details>
                            )}
                          </div>
                        ))
                      ) : (
                        <small>No matching records.</small>
                      )}
                    </section>
                  ))
                ) : (
                  <Empty>
                    {r.status === 'running'
                      ? 'Waiting for the first tool result.'
                      : 'No tool results were recorded.'}
                  </Empty>
                )}
              </Panel>
            </>
          )}
        </Result>
      </>
    );
  return (
    <Panel title="Saved investigations">
      <form
        className="filters"
        onSubmit={(e) => {
          e.preventDefault();
          const q = new FormData(e.target).get('q').trim();
          setQuery(q ? { q } : {});
        }}
      >
        <label>
          <span>Search saved reports</span>
          <input key={search} defaultValue={search} type="search" name="q" maxLength="120" />
        </label>
        <button>Search</button>
      </form>
      {search && <p className="muted">Up to five matching completed reports.</p>}
      <Result state={history}>
        {(rows) => (
          <>
            {rows.length ? (
              <div className="list">
                {rows.map((r) => (
                  <article key={r.id}>
                    <div>
                      <small>
                        {fmtDate(r.created_at)} {r.model && ' · ' + r.model}
                      </small>
                      <h3>{r.excerpt || r.summary || r.error || 'Investigation in progress'}</h3>
                      <span className="pill">{r.status || 'completed'}</span>
                    </div>
                    <Link className="report-link" to={historyPath + '/' + r.id + location.search}>
                      Open
                    </Link>
                  </article>
                ))}
              </div>
            ) : (
              <Empty>
                {search
                  ? 'No reports match your search.'
                  : 'Investigate an incident to create your first report.'}
              </Empty>
            )}
            {!search && (
              <div className="pager">
                <button disabled={page === 1} onClick={() => setPage(page - 1)}>
                  Previous
                </button>
                Page {page}
                <button disabled={rows.length < 25} onClick={() => setPage(page + 1)}>
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </Result>
    </Panel>
  );
}
