import { Dialog } from './Dialog.jsx';
import { useState } from 'react';
import { Empty, Label, Panel, Result, fmtDate, human, useAction, useData } from './Common.jsx';
import { params } from '../services/api.js';
export function Feedback({ api, scope, demo }) {
  const [filter, setFilter] = useState({}),
    [detail, setDetail] = useState(null),
    [page, setPage] = useState(1),
    [rev, bump] = useState(0),
    a = useAction();
  const q = params({ ...scope, ...filter, page });
  const rows = useData(() => api('/feedback?' + q), [api, q, rev]),
    groups = useData(() => api('/feedback/groups?' + params(scope)), [api, params(scope), rev]);
  return (
    <>
      <form
        className="filters"
        onSubmit={(e) => {
          e.preventDefault();
          const v = Object.fromEntries(new FormData(e.target));
          for (const k of ['from', 'to']) if (v[k]) v[k] = new Date(v[k]).toISOString();
          setFilter(v);
          setPage(1);
        }}
      >
        {['q', 'product', 'order', 'from', 'to'].map((k, i) => (
          <Label
            key={k}
            name={['Search reviews', 'Product ID', 'Order ID', 'From', 'Until (exclusive)'][i]}
          >
            <input name={k} type={i > 2 ? 'datetime-local' : 'search'} />
          </Label>
        ))}
        <Label name="Aspect">
          <select name="category" defaultValue="">
            <option value="">All aspects</option>
            {['payment', 'fit', 'delivery', 'quality', 'stock', 'service', 'other'].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </Label>
        <button>Apply</button>
      </form>
      <Panel
        title="Issue groups"
        action={
          !demo && (
            <button
              className="secondary"
              disabled={a.busy}
              onClick={() =>
                a.run(async () => {
                  const r = await api('/feedback/classify', 'POST', scope);
                  bump(rev + 1);
                  return r.classified + ' reviews classified · ' + r.calls + ' AI calls.';
                })
              }
            >
              {a.busy ? 'Classifying…' : 'Classify next batch'}
            </button>
          )
        }
      >
        <Result state={groups}>
          {(data) =>
            data.length ? (
              <div className="tags">
                {data.map((g) => (
                  <span key={g.issue}>
                    {human(g.issue)} · {g.reviews}
                  </span>
                ))}
              </div>
            ) : (
              <Empty>No classified issue groups yet.</Empty>
            )
          }
        </Result>
        {a.feedback}
      </Panel>
      {detail && (
        <Dialog drawer title="Review details" onClose={() => setDetail(null)}>
          <p className="summary">{detail.text}</p>
          <dl>
            {Object.entries({
              Review: detail.external_id,
              Source: detail.source_id,
              Received: fmtDate(detail.occurred_at),
              Channel: detail.channel,
              Rating: detail.rating,
              Product: detail.product_id,
              Order: detail.order_id,
              'Payment method': detail.method,
              Classification: detail.sentiment ? 'Classified' : 'Unclassified',
              Sentiment: detail.sentiment,
              Aspects: detail.aspects?.map(human).join(', '),
              Issues: detail.issues?.map(human).join(', '),
            }).map(([key, value]) => (
              <div className="detail-row" key={key}>
                <dt>{key}</dt>
                <dd>{value ?? '—'}</dd>
              </div>
            ))}
          </dl>
        </Dialog>
      )}
      <Panel title="Customer reviews">
        <Result state={rows}>
          {(data) => (
            <>
              {data.length ? (
                data.map((r) => (
                  <article className="review" key={r.source_id + r.external_id}>
                    <small>
                      {fmtDate(r.occurred_at)} · {r.external_id} · {r.channel}
                    </small>
                    <p>{r.text}</p>
                    <div className="tags">
                      {[r.sentiment || 'Unclassified', ...(r.aspects || []), ...(r.issues || [])].map(
                        (x, i) => (
                          <span key={i} className={x === r.sentiment ? 'sentiment-' + x : undefined}>
                            {human(x)}
                          </span>
                        ),
                      )}
                    </div>
                    <button className="link" onClick={() => setDetail(r)}>
                      Review details
                    </button>
                  </article>
                ))
              ) : (
                <Empty>No reviews match these filters.</Empty>
              )}
              <div className="pager">
                <button className="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>
                  Previous
                </button>
                Page {page}
                <button
                  className="secondary"
                  disabled={data.length < 25}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </div>
            </>
          )}
        </Result>
      </Panel>
    </>
  );
}
