import '../src/config/env.js';
import { randomUUID } from 'node:crypto';
import { closeDatabasePool } from '../src/db/pool.js';
import { migrate } from '../scripts/migrate.js';
import app from '../src/app.js';
export const integration = !!process.env.TEST_DATABASE_URL;
export async function fixture(t) {
  const url = new URL(process.env.TEST_DATABASE_URL);
  if (!/test/i.test(url.pathname) || process.env.TEST_DATABASE_URL === process.env.DATABASE_URL)
    throw new Error('A separate test database is required.');
  const original = process.env.DATABASE_URL;
  const daily = process.env.AI_MAX_DAILY_GENERATION_CALLS;
  // Mocked investigator tests share this disposable DB with opt-in real provider runs.
  // Keep the operator's live AI allowance for the standalone provider smoke command.
  if (process.env.NODE_TEST_CONTEXT) process.env.AI_MAX_DAILY_GENERATION_CALLS = '1000';
  process.env.DATABASE_URL = url.href;
  t.after(() => {
    if (original) process.env.DATABASE_URL = original;
    else delete process.env.DATABASE_URL;
    if (daily) process.env.AI_MAX_DAILY_GENERATION_CALLS = daily;
    else delete process.env.AI_MAX_DAILY_GENERATION_CALLS;
  });
  await migrate();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await closeDatabasePool();
  });
  async function request(method, path, body, token) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: response.status === 204 ? null : await response.json() };
  }
  const credentials = { email: randomUUID() + '@example.test', password: randomUUID() };
  const registration = await request('POST', '/api/v1/auth/register', credentials);
  if (registration.status !== 201)
    throw new Error('Fixture registration failed: ' + JSON.stringify(registration));
  const token = registration.body.token;
  const workspace = (await request('POST', '/api/v1/workspaces', { name: 'Test' }, token)).body;
  const api = (method, path, body) =>
    request(method, '/api/v1/workspaces/' + workspace.id + path, body, token);
  return {
    request,
    token,
    workspace,
    api,
    credentials,
    origin: 'http://127.0.0.1:' + server.address().port,
  };
}
