import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Brand, Health, Label, useAction } from './Common.jsx';
import { request } from '../services/api.js';
export function Access({ onSession, register, state }) {
  const [visible, show] = useState(false),
    a = useAction();
  function submit(e) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    a.run(async () =>
      onSession(await request('/auth/' + (register ? 'register' : 'login'), { method: 'POST', body })),
    );
  }
  return (
    <main className="access">
      <header className="topbar">
        <Brand />
        <Health />
      </header>
      <div className="access-grid">
        <section className="access-story">
          <p className="kicker">Business intelligence</p>
          <h1>Investigate changes in business performance.</h1>
          <p className="intro">
            Connect customer feedback with the orders, payments and stock movements behind each incident.
          </p>
        </section>
        <section className="panel access-form">
          <h2>{register ? 'Create your account' : 'Sign in to your workspace'}</h2>
          {state?.from && (
            <p className="message">
              {state.expired
                ? 'Your session expired. Sign in again to continue.'
                : 'Sign in to open this workspace. Reloading requires a new sign-in.'}
            </p>
          )}
          <form onSubmit={submit}>
            <Label name="Email">
              <input type="email" required name="email" autoComplete="email" />
            </Label>
            <div>
              <label htmlFor="auth-password">Password</label>
              <div className="password">
                <input
                  id="auth-password"
                  type={visible ? 'text' : 'password'}
                  required
                  minLength={12}
                  maxLength={128}
                  name="password"
                  autoComplete={register ? 'new-password' : 'current-password'}
                />
                <button
                  type="button"
                  className="secondary"
                  aria-label={visible ? 'Hide password' : 'Show password'}
                  aria-pressed={visible}
                  onClick={() => show(!visible)}
                >
                  {visible ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>
            {register && <small>Use 12 or more characters.</small>}
            <button disabled={a.busy}>
              {a.busy ? 'Connecting…' : register ? 'Create account →' : 'Sign in →'}
            </button>
          </form>
          <Link to={register ? '/login' : '/register'} state={state}>
            {register ? 'Use an existing account' : 'Create an account'}
          </Link>
          <hr />
          <button
            className="secondary"
            disabled={a.busy}
            onClick={() =>
              a.run(async () => onSession(await request('/auth/demo', { method: 'POST', body: {} })))
            }
          >
            Explore synthetic demo
          </button>
          {a.feedback}
        </section>
      </div>
    </main>
  );
}
export function WorkspaceForm({ create }) {
  const a = useAction();
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const body = Object.fromEntries(new FormData(e.target));
        a.run(() => create(body));
      }}
    >
      <Label name="Workspace name">
        <input required name="name" maxLength="80" placeholder="Business name" />
      </Label>
      <Label name="Timezone">
        <input required name="timezone" defaultValue="Asia/Kolkata" />
      </Label>
      <Label name="Currency">
        <select name="currency">
          {['INR', 'USD', 'EUR', 'GBP'].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </Label>
      <button disabled={a.busy}>Create workspace</button>
      {a.feedback}
    </form>
  );
}
