import { Component, useEffect, useRef, useState } from 'react';
import { getHealth, getDatabaseHealth } from '../services/health.js';
export function Brand() {
  return (
    <span className="brand">
      <span className="brand-mark" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span>
        InsightTrace <strong>AI</strong>
      </span>
    </span>
  );
}
export function Health() {
  const [state, set] = useState([]),
    [retry, bump] = useState(0);
  useEffect(() => {
    let active = true;
    set([]);
    Promise.allSettled([getHealth(), getDatabaseHealth()]).then((r) => {
      if (active) set(r.map((x) => x.status === 'fulfilled'));
    });
    return () => {
      active = false;
    };
  }, [retry]);
  return (
    <div className="health" aria-live="polite">
      {['Backend', 'Database'].map((x, i) => (
        <span key={x}>
          <i className={state.length ? (state[i] ? 'ok' : 'down') : ''} />
          {x} {state.length ? (state[i] ? 'connected' : 'unavailable') : 'checking…'}
        </span>
      ))}
      <button className="link" onClick={() => bump(retry + 1)} aria-label="Check connections">
        ↻
      </button>
    </div>
  );
}
export function useData(load, deps) {
  const [state, set] = useState({ loading: true });
  const [attempt, setAttempt] = useState(0);
  const retry = () => setAttempt((n) => n + 1);
  useEffect(() => {
    let active = true;
    set({ loading: true });
    Promise.resolve()
      .then(() => (active ? load() : undefined))
      .then((data) => {
        if (active) set({ data });
      })
      .catch((e) => {
        if (active) set({ error: e.message });
      });
    return () => {
      active = false;
    };
  }, [...deps, attempt]);
  return { ...state, retry };
}
export function Result({ state, children }) {
  if (state.loading)
    return (
      <p className="message" role="status">
        Loading…
      </p>
    );
  if (state.error)
    return (
      <p className="message error" role="alert">
        {state.error}{' '}
        {state.retry && (
          <button className="link" onClick={state.retry}>
            Retry
          </button>
        )}
      </p>
    );
  return children(state.data);
}
export function useAction() {
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [failed, setFailed] = useState(false);
  const locked = useRef(false);
  useEffect(() => {
    if (!notice || failed) return;
    const timer = setTimeout(() => setNotice(''), 6500);
    return () => clearTimeout(timer);
  }, [notice, failed]);
  async function run(fn) {
    if (locked.current) return;
    locked.current = true;
    setFailed(false);
    setNotice('');
    setBusy(true);
    try {
      const message = await fn();
      if (typeof message === 'string') setNotice(message);
    } catch (e) {
      setFailed(true);
      setNotice(e.message || 'Request failed.');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return {
    busy,
    notice,
    run,
    clear: () => setNotice(''),
    feedback: notice ? (
      <div role={failed ? 'alert' : 'status'} className={failed ? 'message error' : 'toast'}>
        {notice}
        <button className="icon-button" aria-label="Dismiss message" onClick={() => setNotice('')}>
          ×
        </button>
      </div>
    ) : null,
  };
}
export function Panel({ title, children, action }) {
  return (
    <section className="panel">
      <header>
        <h2>{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}
export function Label({ name, children }) {
  return (
    <label>
      <span>{name}</span>
      {children}
    </label>
  );
}
export function Empty({ children }) {
  return <p className="empty">{children}</p>;
}
export const fmtDate = (value, zone) =>
  value
    ? new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: zone,
      }).format(new Date(value))
    : '—';
export const human = (key) => key.replaceAll('_', ' ').replace(/([a-z])([A-Z])/g, '$1 $2');

export class PageBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed)
      return (
        <section className="panel" role="alert">
          <h2>This page could not be displayed</h2>
          <p>Try opening it again.</p>
          <button onClick={() => this.setState({ failed: false })}>Retry page</button>
        </section>
      );
    return this.props.children;
  }
}
