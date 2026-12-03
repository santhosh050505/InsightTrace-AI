import { Label, Panel, Result, useAction, useData } from './Common.jsx';
export function Investigator({ api, start }) {
  const options = useData(() => api('/anomalies'), [api]),
    action = useAction();
  return (
    <Panel title="Investigate an incident">
      <Result state={options}>
        {(rows) =>
          rows.length ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const id = new FormData(e.target).get('incident');
                action.run(() => start(id));
              }}
            >
              <Label name="Incident">
                <select name="incident">
                  {rows.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.metric.replaceAll('_', ' ')} · {new Date(i.current_from).toLocaleDateString()} ·{' '}
                      {i.details.severity}
                    </option>
                  ))}
                </select>
              </Label>
              <p className="muted">
                The investigator compares the two periods, retrieves matching reviews and saves its
                evidence with the report.
              </p>
              <button disabled={action.busy}>{action.busy ? 'Starting…' : 'Start investigation'}</button>
            </form>
          ) : (
            <p>Check a period on the Incidents page first.</p>
          )
        }
      </Result>
      {action.feedback}
    </Panel>
  );
}
export function Settings({ w, api, update, demo }) {
  const a = useAction();
  return (
    <Panel title="Workspace settings">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = Object.fromEntries(new FormData(e.target));
          a.run(async () => {
            update(
              await api('/settings', 'PATCH', {
                ...data,
                threshold: Number(data.threshold) / 100,
                min_sample: Number(data.min_sample),
              }),
            );
            return 'Settings saved.';
          });
        }}
      >
        <fieldset disabled={demo || a.busy}>
          {[
            ['Name', 'name', w.name],
            ['Timezone', 'timezone', w.timezone],
            ['Alert threshold (%)', 'threshold', w.threshold * 100],
            ['Minimum sample', 'min_sample', w.min_sample],
          ].map(([label, key, value], i) => (
            <Label name={label} key={key}>
              <input
                name={key}
                defaultValue={value}
                required
                type={i > 1 ? 'number' : 'text'}
                min={i > 1 ? (i === 2 ? '0.001' : '1') : undefined}
                max={i > 1 ? (i === 2 ? '500' : '10000') : undefined}
                step={i === 2 ? 'any' : undefined}
              />
            </Label>
          ))}
          <p>Workspace currency · {w.currency}</p>
          <button disabled={a.busy}>Save settings</button>
        </fieldset>
      </form>
      {a.feedback}
    </Panel>
  );
}
