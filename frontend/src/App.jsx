import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  BrowserRouter,
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';
import { Access, WorkspaceForm } from './components/Access.jsx';
import {
  Brand,
  Health,
  Label,
  PageBoundary,
  Panel,
  Result,
  useAction,
  useData,
} from './components/Common.jsx';
import { Investigator, Settings } from './components/WorkspaceTools.jsx';
import { Icon } from './components/Icon.jsx';
const Analytics = lazy(() =>
  import('./components/Analytics.jsx').then((m) => ({ default: m.Analytics })),
);
import { Feedback } from './components/Feedback.jsx';
import { Sources } from './components/Sources.jsx';
const Reports = lazy(() => import('./components/Reports.jsx').then((m) => ({ default: m.Reports })));
import { request } from './services/api.js';
import './styles.css';

const pages = {
  overview: ['Overview', 'Overview'],
  analytics: ['Analytics', 'Analytics'],
  sources: ['Sources', 'Data Sources'],
  feedback: ['Feedback', 'Feedback Intelligence'],
  incidents: ['Incidents', 'Incidents'],
  investigator: ['Investigator', 'AI Investigator'],
  reports: ['Reports', 'Reports and History'],
  settings: ['Settings', 'Settings'],
};
function Missing({ session }) {
  return (
    <main className="onboard">
      <Brand />
      <Panel title="Page unavailable">
        <p>Check the address or choose a workspace you can access.</p>
        <Link to={session ? '/workspaces' : '/login'}>
          {session ? 'Choose a workspace' : 'Go to sign in'}
        </Link>
      </Panel>
    </main>
  );
}

function Console({ w, list, call, session, update, signOut, logout }) {
  const { section, job } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [rev, reload] = useState(0);
  const [source, setSource] = useState(undefined);
  const [menu, setMenu] = useState(false);
  const [created, setCreated] = useState(Boolean(location.state?.created));
  useEffect(() => {
    if (!created) return;
    const timer = setTimeout(() => setCreated(false), 6500);
    return () => clearTimeout(timer);
  }, [created]);
  const [range, setRange] = useState({ period: 'day', date: session.user.demo ? '2026-11-27' : '' });
  const active = useRef();
  useLayoutEffect(() => {
    active.current = new AbortController();
    return () => active.current.abort();
  }, [w.id]);
  const root = '/workspaces/' + w.id;
  const api = useCallback(
    (path, method, body) => call(root + path, method, body, active.current?.signal),
    [call, root],
  );
  const sources = useData(() => api('/sources'), [api, rev]);
  const demo = session.user.demo;
  const selected =
    source === undefined && demo ? sources.data?.[0] : sources.data?.find((s) => s.id === source);
  const scope = selected ? { source: selected.id } : {};
  const info = Object.hasOwn(pages, section) && pages[section];
  const pathRef = useRef(location.pathname);
  pathRef.current = location.pathname;
  function choose(src) {
    setSource(src?.id ?? null);
    if (src?.synthetic) setRange({ period: 'day', date: '2026-11-27' });
  }
  function open(id) {
    navigate(root + '/reports' + (id ? '/' + id : ''));
  }
  async function start(anomalyId) {
    const origin = location.pathname;
    const result = await api('/investigations', 'POST', { anomalyId });
    if (!active.current.signal.aborted && pathRef.current === origin) open(result.id);
  }
  useEffect(() => {
    setMenu(false);
    if (info) document.title = info[1] + ' · InsightTrace AI';
  }, [location.pathname, info]);
  if (
    !info ||
    (job && (section !== 'reports' || !/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(job)))
  )
    return <Missing session />;
  const [kind, title] = info;
  const scopeReady = sources.data !== undefined || (!demo && !source);
  return (
    <div className="console">
      <a className="skip" href="#main-content">
        Skip to content
      </a>
      <aside>
        <Brand />
        <button
          className="menu-toggle"
          aria-expanded={menu}
          aria-controls="main-nav"
          onClick={() => setMenu(!menu)}
        >
          <Icon name="Menu" />
          Menu
        </button>
        <nav id="main-nav" className={menu ? 'is-open' : ''} aria-label="Main navigation">
          {Object.entries(pages).map(([slug, [icon, label]]) => (
            <NavLink to={root + '/' + slug} key={slug} onClick={() => setMenu(false)}>
              <Icon name={icon} />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="side-bottom">
          {demo ? 'Synthetic demo workspace' : w.name}
          <br />
          {w.timezone} · {w.currency}
        </div>
      </aside>
      <main className="content" id="main-content" tabIndex={-1}>
        <header className="workspace-header">
          <div>
            <div className="breadcrumb">
              <Link to="/workspaces">Workspaces</Link>
              <span>/</span>
              {w.name}
            </div>
            <h1>{title}</h1>
          </div>
          <div className="account-row">
            <Label name="Workspace">
              <select
                value={w.id}
                onChange={(e) => navigate('/workspaces/' + e.target.value + '/overview')}
              >
                {list.map((x) => (
                  <option value={x.id} key={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </Label>
            <details className="account-menu">
              <summary>
                <Icon name="Account" />
                Account
              </summary>
              <div>
                <small>{session.user.email}</small>
                <Link to="/workspaces">Manage workspaces</Link>
                <br />
                <button
                  className="link"
                  disabled={logout.busy}
                  onClick={async () => {
                    active.current.abort();
                    active.current = new AbortController();
                    await signOut();
                  }}
                >
                  Sign out
                </button>
              </div>
            </details>
          </div>
        </header>
        {created && (
          <div className="toast" role="status">
            Workspace created.
            <button
              className="icon-button"
              aria-label="Dismiss message"
              onClick={() => setCreated(false)}
            >
              ×
            </button>
          </div>
        )}
        {logout.feedback}
        <PageBoundary key={location.pathname}>
          <Suspense
            fallback={
              <p className="message" role="status">
                Loading page…
              </p>
            }
          >
            {['Overview', 'Analytics', 'Sources', 'Feedback', 'Incidents'].includes(kind) && (
              <div className="source-filter">
                <Label name="Data source">
                  <select
                    disabled={sources.loading}
                    value={selected?.id || ''}
                    onChange={(e) => choose(sources.data?.find((s) => s.id === e.target.value))}
                  >
                    <option value="">All workspace sources</option>
                    {sources.data?.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </Label>
                {(selected?.synthetic ||
                  demo ||
                  (!selected && sources.data?.some((s) => s.synthetic))) && (
                  <span className="pill">Includes synthetic data</span>
                )}
                {sources.error && <Result state={sources} />}
              </div>
            )}
            {!scopeReady &&
              sources.loading &&
              ['Overview', 'Analytics', 'Incidents', 'Feedback'].includes(kind) && (
                <Result state={sources} />
              )}
            {scopeReady && ['Overview', 'Analytics', 'Incidents'].includes(kind) && (
              <Analytics
                api={api}
                scope={scope}
                range={range}
                setRange={setRange}
                kind={kind}
                investigate={start}
                demo={demo}
                currency={w.currency}
                timezone={w.timezone}
              />
            )}
            {kind === 'Sources' && (
              <Sources
                api={api}
                source={selected}
                refresh={() => reload((n) => n + 1)}
                choose={choose}
                demo={demo}
              />
            )}
            {scopeReady && kind === 'Feedback' && (
              <Feedback key={selected?.id} api={api} scope={scope} demo={demo} />
            )}
            {kind === 'Reports' && <Reports api={api} job={job} start={start} />}
            {kind === 'Investigator' && <Investigator api={api} start={start} />}
            {kind === 'Settings' && (
              <>
                <Settings w={w} api={api} update={update} demo={demo} />
                <Panel title="Service connections">
                  <Health />
                </Panel>
              </>
            )}
          </Suspense>
        </PageBoundary>
      </main>
    </div>
  );
}

function Workspace({ session, end }) {
  const { wid, section } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const logout = useAction();
  const [changes, setChanges] = useState({});
  const call = useCallback(
    async (path, method, body, signal) => {
      try {
        return await request(path, { token: session.token, method, body, signal });
      } catch (e) {
        if (e.status === 401 && !signal?.aborted) end(true);
        throw e;
      }
    },
    [session, end],
  );
  const list = useData(() => call('/workspaces'), [call]);
  const update = (w) => setChanges((old) => ({ ...old, [w.id]: w }));
  const signOut = () =>
    logout.run(async () => {
      await call('/auth/logout', 'POST', {});
      end(false);
    });
  return (
    <Result state={list}>
      {(rows) => {
        const workspaces = [
          ...new Map([...rows, ...Object.values(changes)].map((w) => [w.id, w])).values(),
        ];
        if (location.pathname === '/home') {
          const legacy = location.state?.legacy?.split('/') || [];
          const page = Object.entries(pages).find(([, [name]]) => name === legacy[0])?.[0];
          if (legacy[0] && !page) return <Missing session />;
          const suffix =
            page === 'reports' && legacy[1] ? '/reports/' + legacy[1] : '/' + (page || 'overview');
          return (
            <Navigate
              replace
              to={workspaces.length === 1 ? '/workspaces/' + workspaces[0].id + suffix : '/workspaces'}
            />
          );
        }
        const w = workspaces.find((x) => x.id === wid);
        if (wid && !w) return <Missing session />;
        if (w && !section) return <Navigate replace to={'/workspaces/' + wid + '/overview'} />;
        if (w)
          return (
            <Console key={w.id} {...{ w, list: workspaces, session, call, update, signOut, logout }} />
          );
        if (location.pathname === '/workspaces/new' && session.user.demo)
          return <Navigate replace to="/workspaces" />;
        const create = !workspaces.length || location.pathname === '/workspaces/new';
        return (
          <main className="onboard">
            <Brand />
            <Panel title={create ? 'Create a workspace' : 'Your workspaces'}>
              {create ? (
                <>
                  <p className="muted">Choose the business, timezone and currency for your data.</p>
                  <WorkspaceForm
                    create={async (body) => {
                      const created = await call('/workspaces', 'POST', body);
                      update(created);
                      navigate('/workspaces/' + created.id + '/sources', {
                        replace: true,
                        state: { created: true },
                      });
                    }}
                  />
                  {workspaces.length > 0 && <Link to="/workspaces">Cancel</Link>}
                </>
              ) : (
                <>
                  <div className="workspace-list">
                    {workspaces.map((x) => (
                      <Link key={x.id} to={'/workspaces/' + x.id + '/overview'}>
                        <strong>{x.name}</strong>
                        <small>
                          {x.timezone} · {x.currency}
                        </small>
                      </Link>
                    ))}
                  </div>
                  {!session.user.demo && <Link to="/workspaces/new">Create workspace</Link>}
                </>
              )}
            </Panel>
            <button className="link" disabled={logout.busy} onClick={signOut}>
              Sign out
            </button>
            {logout.feedback}
          </main>
        );
      }}
    </Result>
  );
}

function Application() {
  const [session, setSession] = useState(null);
  const [exitReason, setExitReason] = useState(null);
  const location = useLocation();
  const end = useCallback((expired) => {
    setExitReason(expired ? 'expired' : 'logout');
    setSession(null);
  }, []);
  useEffect(() => {
    if (location.pathname === '/login') setExitReason(null);
  }, [location.pathname]);
  const from = location.state?.from;
  const destination =
    typeof from === 'string' && (from.startsWith('/workspaces/') || from === '/workspaces')
      ? from
      : '/home';
  const guard = (element) =>
    session ? (
      element
    ) : (
      <Navigate
        replace
        to="/login"
        state={
          exitReason === 'logout'
            ? null
            : { from: location.pathname + location.search, expired: exitReason === 'expired' }
        }
      />
    );
  return (
    <Routes>
      <Route
        path="/"
        element={
          <Navigate
            to={session ? '/home' : '/login'}
            state={{ legacy: location.hash.slice(1) }}
            replace
          />
        }
      />
      {['login', 'register'].map((page) => (
        <Route
          key={page}
          path={'/' + page}
          element={
            session ? (
              <Navigate replace to={destination} state={{ legacy: location.state?.legacy }} />
            ) : (
              <Access
                key={page}
                register={page === 'register'}
                state={location.state}
                onSession={setSession}
              />
            )
          }
        />
      ))}
      {[
        '/home',
        '/workspaces',
        '/workspaces/new',
        '/workspaces/:wid',
        '/workspaces/:wid/:section',
        '/workspaces/:wid/:section/:job',
      ].map((path) => (
        <Route path={path} key={path} element={guard(<Workspace session={session} end={end} />)} />
      ))}
      <Route path="*" element={<Missing session={session} />} />
    </Routes>
  );
}
export default function App() {
  return (
    <BrowserRouter>
      <Application />
    </BrowserRouter>
  );
}
