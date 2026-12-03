import { Dialog } from './Dialog.jsx';
import { useState } from 'react';
import { Empty, Label, Panel, Result, fmtDate, human, useAction, useData } from './Common.jsx';
const types = [
  'products',
  'orders',
  'order_items',
  'payments',
  'refunds',
  'inventory_events',
  'feedback',
];
function Csv({ api, source, refresh }) {
  const [type, setType] = useState('payments'),
    [csv, setCsv] = useState(''),
    [preview, setPreview] = useState(null),
    [mapping, map] = useState({}),
    [statuses, setStatuses] = useState('{}'),
    a = useAction();
  const load = async (file) => {
    setPreview(null);
    setCsv('');
    map({});
    if (!file) return;
    if (file.size > 95000) throw Error('File exceeds 95 KB.');
    setCsv(await file.text());
  };
  async function inspect(next) {
    let statusMap;
    try {
      statusMap = JSON.parse(statuses);
    } catch {
      throw new Error('Enter a valid JSON object for the source status mapping.');
    }
    const result = await api('/sources/' + source + '/csv/preview', 'POST', {
      dataset: type,
      csv,
      mapping: next,
      statuses: statusMap,
    });
    setPreview(result);
  }
  return (
    <Panel title="Import a CSV">
      <div className="filters">
        <Label name="Dataset">
          <select
            disabled={a.busy}
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              map({});
              setPreview(null);
            }}
          >
            {types.map((k) => (
              <option key={k} value={k}>
                {human(k)}
              </option>
            ))}
          </select>
        </Label>
        <Label name="CSV file · up to 95 KB">
          <input
            type="file"
            disabled={a.busy}
            accept=".csv,text/csv"
            onChange={(e) => a.run(() => load(e.target.files[0]))}
          />
        </Label>
      </div>
      <details>
        <summary>Map source status values</summary>
        <Label name='JSON mapping, e.g. {"paid":"captured"}'>
          <input
            disabled={a.busy}
            value={statuses}
            onChange={(e) => {
              setStatuses(e.target.value);
              setPreview(null);
            }}
          />
        </Label>
      </details>
      <button
        className="secondary"
        disabled={!csv || a.busy}
        onClick={() => a.run(() => inspect(mapping))}
      >
        Preview rows
      </button>
      {preview && (
        <>
          <div className="mapping">
            {preview.fields.map((f) => (
              <Label key={f} name={human(f)}>
                <select
                  disabled={a.busy}
                  value={mapping[f] ?? (preview.headers.includes(f) ? f : '')}
                  onChange={(e) => {
                    const next = { ...mapping };
                    if (e.target.value) next[f] = e.target.value;
                    else delete next[f];
                    map(next);
                    setPreview(null);
                    a.run(() => inspect(next));
                  }}
                >
                  <option value="">Select column</option>
                  {preview.headers.map((h) => (
                    <option key={h}>{h}</option>
                  ))}
                </select>
              </Label>
            ))}
          </div>
          <p>
            {preview.total} rows · {preview.errors.length} validation errors
          </p>
          {preview.errors.slice(0, 10).map((e) => (
            <p key={e.row} className="error">
              Row {e.row} · {e.message}
            </p>
          ))}
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {preview.fields.map((f) => (
                    <th key={f}>{f}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.preview.map((r, i) => (
                  <tr key={i}>
                    {preview.fields.map((f) => (
                      <td key={f}>{r[f] ?? '—'}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            disabled={a.busy || !!preview.errors.length}
            onClick={() =>
              a.run(async () => {
                const r = await api('/sources/' + source + '/csv/import', 'POST', {
                  dataset: type,
                  csv,
                  mapping,
                  statuses: JSON.parse(statuses),
                });
                refresh();
                return r.accepted + ' saved · ' + r.duplicates + ' duplicates.';
              })
            }
          >
            {a.busy ? 'Processing file…' : 'Import validated file'}
          </button>
        </>
      )}
      {a.feedback}
    </Panel>
  );
}
function Connector({ api, source, demo }) {
  const [checkpoint, setCheckpoint] = useState(source.checkpoint);
  const [rev, bump] = useState(0),
    [raw, key] = useState(''),
    [confirmation, confirm] = useState(null),
    [details, showDetails] = useState(false),
    keyAction = useAction(),
    a = useAction(),
    base = '/sources/' + source.id;
  const history = useData(() => api(base + '/history'), [api, base, rev]),
    keys = useData(() => (demo ? Promise.resolve([]) : api(base + '/keys')), [api, base, rev, demo]);
  async function changeKey() {
    if (confirmation.id) {
      await api(base + '/keys/' + confirmation.id, 'DELETE');
      key('');
    } else {
      const result = await api(base + '/keys', 'POST', {});
      key(result.key);
    }
    confirm(null);
    bump((n) => n + 1);
    return confirmation.id ? 'Key revoked.' : 'New ingestion key issued.';
  }
  return (
    <>
      <Panel
        title={source.name}
        action={
          <button className="secondary" onClick={() => showDetails(true)}>
            Source details
          </button>
        }
      >
        <span className="pill">{source.synthetic ? 'Synthetic source' : 'Imported business data'}</span>
      </Panel>
      {details && (
        <Dialog drawer title="Source details" onClose={() => showDetails(false)}>
          <dl>
            <dt>Name</dt>
            <dd>{source.name}</dd>
            <dt>Source ID</dt>
            <dd>{source.id}</dd>
            <dt>Last successful import</dt>
            <dd>
              {fmtDate(
                history.data?.find((run) => run.status === 'completed')?.created_at || source.last_sync,
              )}
            </dd>
            <dt>Latest run</dt>
            <dd>{history.data?.[0]?.status ?? (history.loading ? 'Loading…' : 'Unavailable')}</dd>
          </dl>
        </Dialog>
      )}
      {confirmation && (
        <Dialog
          title={confirmation.title}
          busy={keyAction.busy}
          onClose={() => confirm(null)}
          description={
            confirmation.id
              ? 'Senders using this key will lose access immediately.'
              : 'Issuing a key revokes any active key for this source. Copy the new key before leaving.'
          }
        >
          {keyAction.feedback}
          <div className="dialog-actions">
            <button className="secondary" disabled={keyAction.busy} onClick={() => confirm(null)}>
              Cancel
            </button>
            <button
              className="destructive"
              disabled={keyAction.busy}
              onClick={() => keyAction.run(changeKey)}
            >
              {keyAction.busy ? 'Saving…' : confirmation.id ? 'Revoke key' : 'Issue key'}
            </button>
          </div>
        </Dialog>
      )}
      {!confirmation && keyAction.feedback}
      {!demo && (
        <>
          <Csv api={api} source={source.id} refresh={() => bump(rev + 1)} />
          <Panel title="Ingestion API">
            <p className="muted">
              The source key authorizes writes to this source. Rotation revokes the previous key.
            </p>
            <button
              className="secondary"
              disabled={a.busy}
              onClick={() => {
                keyAction.clear();
                confirm({ title: 'Issue a new ingestion key?' });
              }}
            >
              Create or rotate key
            </button>
            {raw && (
              <div className="message">
                <Label name="One-time ingestion key">
                  <input
                    readOnly
                    value={raw}
                    type="password"
                    autoComplete="off"
                    onFocus={(e) => e.target.select()}
                  />
                </Label>
                <button
                  className="secondary"
                  onClick={() =>
                    a.run(async () => {
                      await navigator.clipboard.writeText(raw);
                      return 'Key copied.';
                    })
                  }
                >
                  Copy key
                </button>
                <button className="link" onClick={() => key('')}>
                  Dismiss key
                </button>
              </div>
            )}
            <Result state={keys}>
              {(rows) => (
                <div className="list">
                  {!rows.some((k) => !k.revoked_at) && <Empty>No active ingestion key.</Empty>}
                  {rows
                    .filter((k) => !k.revoked_at)
                    .map((k) => (
                      <article key={k.id}>
                        <code>{k.prefix}…</code>
                        <button
                          className="link"
                          disabled={keyAction.busy}
                          onClick={() => {
                            keyAction.clear();
                            confirm({ id: k.id, title: 'Revoke ingestion key?' });
                          }}
                        >
                          Revoke
                        </button>
                      </article>
                    ))}
                </div>
              )}
            </Result>
          </Panel>
          {source.synthetic && source.name.includes('payment-spike') && (
            <Panel title="Read-only FashionKart database">
              <p>Checkpoint {checkpoint}. Each sync reads up to 100 reporting events.</p>
              <button
                disabled={a.busy}
                onClick={() =>
                  a.run(async () => {
                    const r = await api(base + '/sync', 'POST', {});
                    setCheckpoint(r.checkpoint);
                    bump(rev + 1);
                    return (
                      'Checkpoint ' +
                      r.checkpoint +
                      ' · ' +
                      r.accepted +
                      ' saved · ' +
                      (r.hasMore ? 'more available' : 'caught up')
                    );
                  })
                }
              >
                Sync next batch
              </button>
            </Panel>
          )}
        </>
      )}
      {a.feedback}
      <Panel title="Ingestion history">
        <Result state={history}>
          {(rows) =>
            rows.length ? (
              <table>
                <thead>
                  <tr>
                    {['Time', 'Method', 'Status', 'Saved', 'Duplicates'].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td>{fmtDate(r.created_at)}</td>
                      <td>{r.method}</td>
                      <td>
                        <span className="pill">{r.status}</span>
                        {r.errors?.length > 0 && (
                          <details>
                            <summary>View errors</summary>
                            {r.errors.map((e, i) => (
                              <p key={i}>
                                {e.row ? 'Row ' + e.row + ' · ' : ''}
                                {e.message}
                                {e.rejected != null && ' · ' + e.rejected + ' rejected'}
                              </p>
                            ))}
                          </details>
                        )}
                      </td>
                      <td>{r.accepted}</td>
                      <td>{r.duplicates}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <Empty>No imports yet.</Empty>
            )
          }
        </Result>
      </Panel>
    </>
  );
}
export function Sources({ api, source, refresh, choose, demo }) {
  const a = useAction(),
    [creating, setCreating] = useState(false),
    [name, setName] = useState(''),
    [discard, setDiscard] = useState(false),
    createAction = useAction(),
    [scenario, setScenario] = useState('payment-spike');
  return (
    <>
      {!demo && (
        <div className="columns">
          <Panel title="Create a data source">
            <p className="muted">
              Group CSV imports and API events from the same business feed under one source.
            </p>
            <button
              onClick={() => {
                createAction.clear();
                setCreating(true);
              }}
            >
              Add data source
            </button>
            {creating && (
              <Dialog
                title="Create a data source"
                busy={createAction.busy}
                onClose={() => (name.trim() ? setDiscard(true) : setCreating(false))}
              >
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    createAction.run(async () => {
                      const src = await api('/sources', 'POST', { name });
                      refresh();
                      choose(src);
                      setCreating(false);
                      setName('');
                      setDiscard(false);
                      return 'Data source created.';
                    });
                  }}
                >
                  <Label name="Source name">
                    <input
                      name="name"
                      required
                      maxLength={80}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      disabled={createAction.busy}
                    />
                  </Label>
                  {discard && <p role="status">Discard the source name you entered?</p>}
                  <div className="dialog-actions">
                    <button
                      type="button"
                      className="secondary"
                      disabled={createAction.busy}
                      onClick={() => {
                        if (name.trim() && !discard) {
                          setDiscard(true);
                          return;
                        }
                        setName('');
                        setDiscard(false);
                        setCreating(false);
                      }}
                    >
                      {discard ? 'Discard draft' : 'Cancel'}
                    </button>
                    <button disabled={createAction.busy || !name.trim()}>
                      {createAction.busy ? 'Creating…' : 'Create source'}
                    </button>
                  </div>
                </form>
                {createAction.feedback}
              </Dialog>
            )}
            {!creating && createAction.feedback}
          </Panel>
          <Panel title="FashionKart synthetic data">
            <Label name="Scenario">
              <select value={scenario} onChange={(e) => setScenario(e.target.value)}>
                {['payment-spike', 'normal', 'stock-shortage', 'sizing-refunds', 'missing-data'].map(
                  (s) => (
                    <option key={s}>{s}</option>
                  ),
                )}
              </select>
            </Label>
            <p className="muted">Compare 26 and 27 November 2026 in INR.</p>
            <button
              className="secondary"
              disabled={a.busy}
              onClick={() =>
                a.run(async () => {
                  const r = await api('/synthetic', 'POST', { scenario });
                  refresh();
                  choose(r.source);
                  return r.accepted + ' synthetic rows imported.';
                })
              }
            >
              Load scenario
            </button>
            {scenario === 'payment-spike' && (
              <button
                className="link"
                disabled={a.busy}
                onClick={() =>
                  a.run(async () => {
                    const src = await api('/sources/fashionkart', 'POST', {});
                    refresh();
                    choose(src);
                    return 'Database source selected. Sync the next batch below.';
                  })
                }
              >
                Connect the reporting database
              </button>
            )}
          </Panel>
        </div>
      )}
      {a.feedback}
      {source ? (
        <Connector key={source.id} api={api} source={source} demo={demo} />
      ) : (
        <Empty>Select a source to view its imports and connectors.</Empty>
      )}
    </>
  );
}
