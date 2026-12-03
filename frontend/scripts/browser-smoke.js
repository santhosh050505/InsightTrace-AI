import { build, createServer, preview } from 'vite';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';

const frontend = fileURLToPath(new URL('../', import.meta.url));
const profile = await mkdtemp(join(tmpdir(), 'insighttrace-browser-'));
const captures = process.env.SMOKE_SCREENSHOTS;
const binary =
  process.env.BROWSER_BIN ||
  (process.platform === 'win32'
    ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
    : 'google-chrome');
let browser, ws, api, site;
const operator = process.argv.includes('--operator');
const live = process.argv.includes('--investigate');
const productionBundle = process.argv.includes('--production');
async function until(action, ms = 20000) {
  const end = Date.now() + ms;
  let error;
  while (Date.now() < end) {
    try {
      const v = await action();
      if (v) return v;
    } catch (e) {
      error = e;
    }
    await sleep(150);
  }
  throw new Error('Browser smoke condition timed out' + (error ? ' (' + error.message + ')' : ''));
}
try {
  let base = process.env.SMOKE_ORIGIN;
  if (operator && (base || live)) throw Error('Operator smoke requires its isolated test server.');
  if (productionBundle && (base || operator))
    throw Error('The production bundle smoke starts its own guest server.');
  if (base && !['localhost', '127.0.0.1', '[::1]'].includes(new URL(base).hostname))
    throw Error('Browser smoke requires a loopback URL.');
  if (!base) {
    if (operator) {
      await import('../../backend/src/config/env.js');
      const url = process.env.TEST_DATABASE_URL;
      if (!url || url === process.env.DATABASE_URL || !/test/i.test(new URL(url).pathname))
        throw Error('A separate test database is required.');
      process.env.DATABASE_URL = url;
      const { migrate } = await import('../../backend/scripts/migrate.js');
      await migrate();
    }
    const { default: app } = await import('../../backend/src/app.js');
    api = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    process.env.VITE_API_BASE_URL = 'http://127.0.0.1:' + api.address().port;
    if (productionBundle) {
      process.env.PUBLIC_DEMO = 'true';
      const config = {
        root: frontend,
        logLevel: 'warn',
        build: { outDir: join(profile, 'production-site'), emptyOutDir: false },
      };
      await build(config);
      site = await preview({ ...config, preview: { host: '127.0.0.1', port: 0 } });
    } else {
      site = await createServer({
        root: frontend,
        cacheDir: join(profile, 'vite-cache'),
        server: { host: '127.0.0.1', port: 0 },
        logLevel: 'error',
      });
      await site.listen();
    }
    base = 'http://127.0.0.1:' + site.httpServer.address().port;
    const { config } = await import('../../backend/src/config/env.js');
    if (!config.allowedOrigins.includes(base)) config.allowedOrigins.push(base);
  }
  browser = spawn(
    binary,
    [
      '--headless',
      '--disable-gpu',
      '--disable-extensions',
      '--no-first-run',
      '--disable-background-networking',
      '--remote-debugging-port=0',
      '--user-data-dir=' + profile,
      'about:blank',
    ],
    { windowsHide: true, stdio: 'ignore' },
  );
  let launchError;
  browser.on('error', (e) => {
    launchError = e;
  });
  const port = await until(async () => {
    if (launchError) throw launchError;
    return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split(/\r?\n/)[0];
  });
  const tabs = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((ok, no) => {
    ws.onopen = ok;
    ws.onerror = no;
  });
  let seq = 0;
  const waiting = new Map(),
    errors = [];
  let investigationStarts = 0;
  const expectedHttp = new Map();
  const mockResponses = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      waiting.get(m.id)?.(m);
      waiting.delete(m.id);
    }
    if (m.method === 'Fetch.requestPaused') {
      const { requestId, request } = m.params;
      const path = new URL(request.url).pathname;
      const mock = mockResponses.find((x) => x.method === request.method && x.path === path);
      if (!mock) {
        void cdp('Fetch.continueRequest', { requestId });
        return;
      }
      mockResponses.splice(mockResponses.indexOf(mock), 1);
      void cdp('Fetch.fulfillRequest', {
        requestId,
        responseCode: mock.status,
        responseHeaders: [
          { name: 'Content-Type', value: 'application/json' },
          { name: 'Access-Control-Allow-Origin', value: base },
        ],
        body: Buffer.from(JSON.stringify(mock.body)).toString('base64'),
      });
    }
    if (m.method === 'Runtime.exceptionThrown')
      errors.push(
        m.params.exceptionDetails.exception?.description?.slice(0, 300) ||
          m.params.exceptionDetails.text,
      );
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type))
      errors.push(
        'Console ' + m.params.type + ': ' + (m.params.args[0]?.value || '').toString().slice(0, 120),
      );
    if (
      m.method === 'Network.requestWillBeSent' &&
      m.params.request.method === 'POST' &&
      new URL(m.params.request.url).pathname.endsWith('/investigations')
    )
      investigationStarts++;
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      const issue = m.params.response.status + ' ' + new URL(m.params.response.url).pathname;
      if (expectedHttp.get(issue)) expectedHttp.set(issue, expectedHttp.get(issue) - 1);
      else errors.push(issue);
    }
  };
  const cdp = (method, params = {}) =>
    new Promise((ok, no) => {
      const id = ++seq;
      waiting.set(id, (r) => (r.error ? no(Error(r.error.message)) : ok(r.result)));
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) =>
    (await cdp('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const has = async (txt, timeout) => {
    try {
      await until(
        () => evaluate('document.body.innerText.includes(' + JSON.stringify(txt) + ')'),
        timeout,
      );
    } catch {
      throw Error(
        'Expected visible text: ' +
          txt +
          '; route: ' +
          (await evaluate('location.pathname')) +
          '; browser errors: ' +
          errors.join(', '),
      );
    }
  };
  const click = async (txt) => {
    const point = await until(() =>
      evaluate(`(() => {
      const e = [...document.querySelectorAll('button,a,summary')].find(el =>
        el.textContent.trim() === ${JSON.stringify(txt)} && !el.disabled && el.checkVisibility());
      if (!e) return false;
      e.scrollIntoView({block:'center'});
      const r = e.getBoundingClientRect();
      const x=r.x+r.width/2, y=r.y+r.height/2;
      return e.contains(document.elementFromPoint(x,y)) && {x,y};
    })()`),
    ).catch(() => {
      throw Error('Cannot click ' + txt);
    });
    await cdp('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      ...point,
      button: 'left',
      clickCount: 1,
    });
    await cdp('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      ...point,
      button: 'left',
      clickCount: 1,
    });
  };
  const escapeDialog = async () => {
    for (const type of ['keyDown', 'keyUp'])
      await cdp('Input.dispatchKeyEvent', {
        type,
        key: 'Escape',
        code: 'Escape',
        windowsVirtualKeyCode: 27,
      });
    await until(() => evaluate('!document.querySelector("dialog[open]")'));
  };
  const viewport = (width) =>
    cdp('Emulation.setDeviceMetricsOverride', {
      width,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
  async function capture(name) {
    if (!captures) return;
    const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(captures, name + '.png'), Buffer.from(data, 'base64'));
  }
  await cdp('Runtime.enable');
  await cdp('Network.enable');
  await cdp('Page.enable');
  await viewport(1440);
  await cdp('Page.navigate', { url: base });
  await has('Database connected');
  await has('Backend connected');
  await click('↻');
  await has('Database connected');
  await capture('access');
  await cdp('Browser.grantPermissions', {
    origin: base,
    permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'],
  });
  if (operator) {
    const fill = (name, value) =>
      evaluate(
        '((e,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,v);e.dispatchEvent(new Event("input",{bubbles:true}));})(document.querySelector(' +
          JSON.stringify('input[name="' + name + '"]') +
          '),' +
          JSON.stringify(value) +
          ')',
      );
    await cdp('Fetch.enable', { patterns: [{ urlPattern: '*/api/v1/*' }] });
    function mock(method, path, status, body) {
      mockResponses.push({ method, path, status, body });
      if (status >= 400)
        expectedHttp.set(status + ' ' + path, (expectedHttp.get(status + ' ' + path) || 0) + 1);
    }
    async function setField(selector, value) {
      const changed =
        await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)return false;
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,${JSON.stringify(value)});
        e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input',{bubbles:true}));return true;})()`);
      assert.ok(changed, 'Missing field ' + selector);
    }
    const email = randomUUID() + '@example.test',
      password = randomUUID();
    await click('Create an account');
    await click('Create account →');
    assert.equal(await evaluate('document.querySelector("form").checkValidity()'), false);
    await fill('email', email);
    await fill('password', password);
    await click('Show');
    assert.equal(await evaluate('document.querySelector("#auth-password").type'), 'text');
    await click('Hide');
    await click('Create account →');
    await has('Create a workspace');
    await fill('name', 'UI acceptance');
    await click('Create workspace');
    await has('Create a data source');
    await click('Add data source');
    await fill('name', 'Draft source');
    await click('Cancel');
    await has('Discard the source name you entered?');
    await click('Discard draft');
    await click('Add data source');
    await fill('name', 'CSV acceptance');
    await click('Create source');
    await has('Import a CSV');
    await click('Create or rotate key');
    await click('Cancel');
    await click('Create or rotate key');
    await click('Issue key');
    await has('One-time ingestion key');
    await click('Copy key');
    await has('Key copied.');
    await click('Dismiss key');
    await click('Revoke');
    await click('Cancel');
    await click('Create or rotate key');
    await click('Issue key');
    await has('One-time ingestion key');
    await click('Dismiss key');
    await click('Revoke');
    await click('Revoke key');
    await has('Key revoked.');
    await click('Source details');
    await has('Source ID');
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', windowsVirtualKeyCode: 9 });
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', windowsVirtualKeyCode: 9 });
    assert.ok(await evaluate('document.querySelector("dialog").matches(":modal")'));
    await escapeDialog();
    const file = join(profile, 'payments.csv');
    await writeFile(
      file,
      'record_id,occurred_at,status,amount_minor,currency,method\npay-ui,2026-11-27T09:00:00Z,paid,15000,INR,CARD\n',
    );
    const { root } = await cdp('DOM.getDocument');
    const { nodeId } = await cdp('DOM.querySelector', {
      nodeId: root.nodeId,
      selector: 'input[type=file]',
    });
    await cdp('DOM.setFileInputFiles', { nodeId, files: [file] });
    await click('Preview rows');
    await has('1 validation errors');
    await click('Map source status values');
    await setField('details label input', '{"paid":"captured"}');
    await click('Preview rows');
    await has('1 validation errors');
    await setField('.mapping label:first-child select', 'record_id');
    await has('0 validation errors');
    await click('Import validated file');
    await has('1 saved');
    await click('Import validated file');
    await has('1 duplicates');
    await click('Add data source');
    await fill('name', 'CSV acceptance');
    const sourceEndpoint =
      '/api/v1/workspaces/' + (await evaluate('location.pathname.split("/")[2]')) + '/sources';
    expectedHttp.set('409 ' + sourceEndpoint, 1);
    await click('Create source');
    await has('Source name already exists.');
    assert.equal(await evaluate('document.querySelector("dialog input").value'), 'CSV acceptance');
    await click('Cancel');
    await click('Discard draft');
    await click('Load scenario');
    await has('synthetic rows imported');
    await click('Connect the reporting database');
    await has('Database source selected');
    await click('Sync next batch');
    await has('Checkpoint 100');
    await click('Overview');
    await has('45,000');
    await setField('.filters select', 'custom');
    await has('Choose a start date');
    await setField('.filters input[type=date]', '2026-11-27');
    await setField('.filters label:last-child input', '2026-11-28');
    await has('45,000');
    await setField('.filters select', 'day');
    await has('45,000');
    await click('Check this period');
    await has('2 incident(s)');
    await click('AI Investigator');
    await has('Start investigation');
    const workspaceApi = '/api/v1/workspaces/' + (await evaluate('location.pathname.split("/")[2]'));
    for (const [status, message] of [
      [429, 'Application daily AI budget exhausted.'],
      [409, 'Investigation already running.'],
    ]) {
      mock('POST', workspaceApi + '/investigations', status, { error: { message } });
      await click('Start investigation');
      await has(message);
    }
    const jobId = randomUUID(),
      jobPath = workspaceApi + '/investigations/' + jobId;
    const testJob = {
      id: jobId,
      status: 'running',
      provider: 'ollama',
      model: 'UI test fixture',
      created_at: new Date().toISOString(),
      calls: 0,
      tokens: 0,
      steps: [],
    };
    mock('POST', workspaceApi + '/investigations', 202, { id: jobId });
    mock('GET', jobPath, 200, testJob);
    mock('GET', jobPath, 200, { ...testJob, status: 'failed', error: 'AI request timed out.' });
    await click('Start investigation');
    await has('Investigation progress');
    await has('AI request timed out.');
    mock('POST', workspaceApi + '/investigations', 502, {
      error: { message: 'AI response failed validation.' },
    });
    await click('Generate a new investigation');
    await has('AI response failed validation.');
    mock('GET', workspaceApi + '/feedback', 503, { error: { message: 'Database unavailable.' } });
    await click('Feedback Intelligence');
    await has('Database unavailable.');
    await click('Retry');
    await has('UPI payment timed out');
    const fixtureRows = Array.from({ length: 25 }, (_, i) => ({
      external_id: 'fixture-' + i,
      source_id: 'test',
      text: 'Pagination fixture',
      channel: 'test',
    }));
    mock('GET', workspaceApi + '/feedback', 200, fixtureRows);
    await setField('input[name=q]', 'pagecheck');
    await click('Apply');
    await has('Pagination fixture');
    await click('Next');
    await has('Page 2');
    await click('Previous');
    await has('Page 1');
    await has('Classify next batch');
    mock('POST', workspaceApi + '/feedback/classify', 503, {
      error: { message: 'AI provider unavailable.' },
    });
    await click('Classify next batch');
    await has('AI provider unavailable.');
    mock('POST', workspaceApi + '/feedback/classify', 200, { classified: 2, calls: 1 });
    await click('Classify next batch');
    await has('2 reviews classified');
    mock(
      'GET',
      workspaceApi + '/investigations',
      200,
      Array.from({ length: 25 }, () => ({
        id: randomUUID(),
        status: 'failed',
        error: 'Pagination fixture',
      })),
    );
    await click('Reports and History');
    await has('Pagination fixture');
    await click('Next');
    await has('Page 2');
    await click('Previous');
    await has('Page 1');
    await click('Settings');
    await has('Save settings');
    await click('Save settings');
    await has('Settings saved.');
    const original = await evaluate('location.pathname.split("/")[2]');
    await click('Workspaces');
    await click('Create workspace');
    await fill('name', 'Second workspace');
    await click('Create workspace');
    await has('Data Sources');
    await until(() => evaluate('location.pathname.endsWith("/sources")'));
    const second = await evaluate('location.pathname.split("/")[2]');
    assert.notEqual(original, second);
    assert.equal(await evaluate('document.body.innerText.includes("CSV acceptance")'), false);
    await evaluate(
      '(()=>{const e=document.querySelector(".account-row select");e.value=' +
        JSON.stringify(original) +
        ';e.dispatchEvent(new Event("change",{bubbles:true}));})()',
    );
    await has('Collected revenue');
    await evaluate('history.back()');
    await has('Create a data source');
    await evaluate('history.forward()');
    await has('Collected revenue');
    await click('Account');
    await click('Sign out');
    await has('Sign in to your workspace');
    await fill('email', email);
    await fill('password', password);
    await fill('password', randomUUID());
    expectedHttp.set('401 /api/v1/auth/login', 1);
    await click('Sign in →');
    await has('Email or password is incorrect.');
    await fill('password', password);
    await click('Sign in →');
    await has('Your workspaces');
    await click('UI acceptanceAsia/Kolkata · INR');
    await has('Collected revenue');
    await click('Account');
    await click('Sign out');
    await has('Sign in to your workspace');
    assert.equal(mockResponses.length, 0);
    assert.ok([...expectedHttp.values()].every((count) => count === 0));
    assert.deepEqual(errors, []);
    console.log(
      'Operator browser passed: registration, workspace/source creation, file upload, preview, import, replay, scenario, incident detection, settings, sign-out and login.',
    );
  } else {
    await click('Explore synthetic demo');
    await has('Collected revenue');
    await has('45,000');
    await capture('overview');
    await click('Analytics');
    await has('Period comparison');
    await has('Payment methods');
    await click('Feedback Intelligence');
    await has('UPI payment timed out');
    await click('Review details');
    await has('Classification');
    await escapeDialog();
    assert.equal(await evaluate('document.activeElement.textContent'), 'Review details');
    await evaluate('document.querySelector("input[name=q]").value="absentkeyword"');
    await click('Apply');
    await has('No reviews match these filters.');
    await evaluate('document.querySelector("input[name=q]").value=""');
    await click('Apply');
    await has('UPI payment timed out');
    await click('Incidents');
    await has('Payment failure rate');
    await click('Incident details');
    await has('Recorded numerical anomaly');
    await escapeDialog();
    await click('Data Sources');
    await has('Ingestion history');
    await click('Reports and History');
    await has('Saved investigations');
    await evaluate('document.querySelector("input[name=q]").value="zzabsentword"');
    await click('Search');
    await has('No reports match your search.');
    await evaluate('document.querySelector("input[name=q]").value="revenue"');
    await click('Search');
    await has('Up to five matching completed reports.');
    await has('Open');
    await click('Open');
    await has('Observed findings');
    await has('Evidence and execution trace');
    await click('E1');
    assert.ok(
      await evaluate('document.querySelector("#e-E1").getBoundingClientRect().top < innerHeight'),
    );
    const reportPath = await evaluate('location.pathname');
    await click('← Report history');
    await has('Saved investigations');
    await evaluate('history.back()');
    await has('Observed findings');
    assert.equal(investigationStarts, 0);
    if (live) {
      await click('AI Investigator');
      await has('Start investigation');
      const started = Date.now();
      await click('Start investigation');
      await has('Investigation progress');
      await has('Observed findings', 620000);
      await has('Evidence and execution trace');
      console.log('User-triggered local investigation completed in', Date.now() - started, 'ms.');
    }
    for (const width of [1440, 1280, 768, 390]) {
      await viewport(width);
      assert.ok(
        await evaluate('document.documentElement.scrollWidth <= innerWidth'),
        'Report overflows at ' + width,
      );
      await capture('report-' + width);
    }
    for (const width of [1440, 1280, 768, 390]) {
      await viewport(width);
      for (const [label, ready] of [
        ['Overview', 'Payment performance'],
        ['Analytics', 'Period comparison'],
        ['Data Sources', 'Ingestion history'],
        ['Feedback Intelligence', 'Customer reviews'],
        ['Incidents', 'Incident history'],
        ['AI Investigator', 'Start investigation'],
        ['Reports and History', 'Saved investigations'],
        ['Settings', 'Workspace settings'],
      ]) {
        if (width === 390) await click('Menu');
        await click(label);
        await has(ready);
        assert.ok(
          await evaluate('document.documentElement.scrollWidth <= innerWidth'),
          label + ' overflows at ' + width,
        );
      }
    }
    await click('Menu');
    await click('Overview');
    await has('Collected revenue');
    assert.ok(
      await evaluate('document.documentElement.scrollWidth <= window.innerWidth'),
      'Mobile layout overflows',
    );
    await capture('mobile-overview');
    await click('Menu');
    await click('Settings');
    await has('Workspace settings');
    await click('Account');
    await click('Sign out');
    await has('Sign in to your workspace');
    await cdp('Page.navigate', { url: base + reportPath });
    await has('Sign in to open this workspace');
    await click('Explore synthetic demo');
    await has('Observed findings');
    await cdp('Page.reload');
    await has('Sign in to open this workspace');
    await click('Explore synthetic demo');
    await has('Observed findings');
    assert.equal(investigationStarts, live ? 1 : 0);
    await cdp('Page.navigate', { url: base + '/missing-route' });
    await has('Page unavailable');
    assert.deepEqual(errors, []);
    console.log(
      'Browser passed: health, demo, revenue, analytics, inbox, incidents, source history, saved evidence, mobile width, settings, logout.',
    );
  }
} finally {
  ws?.close();
  browser?.kill();
  if (site) await site.close();
  if (api) await new Promise((ok) => api.close(ok));
  await (await import('../../backend/src/db/pool.js')).closeDatabasePool();
}
