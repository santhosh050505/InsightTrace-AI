import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, integration } from './fixture.js';
import { randomBytes, scryptSync } from 'node:crypto';
import { query } from '../src/db/query.js';
import { digest } from '../src/modules/accounts.js';
test(
  'health, registration, password login, session invalidation and ownership',
  { skip: !integration },
  async (t) => {
    const { api, request, credentials, workspace, token } = await fixture(t);
    assert.equal((await request('GET', '/api/health/db')).status, 200);
    assert.equal((await request('POST', '/api/v1/auth/login', credentials)).status, 200);
    assert.equal(
      (await request('POST', '/api/v1/auth/login', { ...credentials, password: 'wrong-password-long' }))
        .status,
      401,
    );
    const other = await request('POST', '/api/v1/auth/register', {
      ...credentials,
      email: 'other-' + credentials.email,
    });
    assert.equal(
      (await request('PATCH', '/api/v1/workspaces/' + workspace.id + '/settings', {}, other.body.token))
        .status,
      404,
    );
    assert.equal(
      (await request('PUT', '/api/v1/workspaces/' + workspace.id + '/settings', {})).status,
      401,
    );
    assert.equal(
      (
        await api('PATCH', '/settings', {
          name: 'Edited',
          timezone: 'UTC',
          threshold: 0.3,
          min_sample: 20,
        })
      ).status,
      200,
    );
    assert.equal((await request('POST', '/api/v1/auth/logout', {}, token)).status, 204);
    assert.equal((await request('GET', '/api/v1/workspaces', undefined, token)).status, 401);
  },
);

test('session storage, expiry and compatible password upgrades', { skip: !integration }, async (t) => {
  const { request, token, workspace, credentials } = await fixture(t);
  const route = '/api/v1/auth/';
  const {
    rows: [session],
  } = await query(
    'SELECT token_hash,extract(epoch FROM expires_at-now()) AS remaining FROM sessions WHERE user_id=$1',
    [workspace.owner_id],
  );
  assert.ok(session.token_hash === digest(token));
  assert.ok(Number(session.remaining) > 28740 && Number(session.remaining) <= 28800);
  assert.equal((await request('POST', route + 'register', credentials)).status, 409);
  assert.equal(
    (await request('POST', route + 'register', { ...credentials, password: 'short' })).status,
    400,
  );
  assert.equal((await request('GET', '/api/v1/workspaces', undefined, 'invalid')).status, 401);
  await query('UPDATE sessions SET expires_at=now() WHERE token_hash=$1', [digest(token)]);
  assert.equal((await request('GET', '/api/v1/workspaces', undefined, token)).status, 401);
  const salt = randomBytes(16).toString('hex');
  const oldHash = scryptSync(credentials.password, salt, 64, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 67108864,
  }).toString('hex');
  await query('UPDATE users SET password_hash=$2 WHERE id=$1', [
    workspace.owner_id,
    salt + ':' + oldHash,
  ]);
  assert.equal((await request('POST', route + 'login', credentials)).status, 200);
  const upgraded = await query('SELECT password_hash FROM users WHERE id=$1', [workspace.owner_id]);
  assert.ok(/^scrypt-v2:[a-f0-9]{32}:[a-f0-9]{128}$/.test(upgraded.rows[0].password_hash));
  assert.equal((await request('POST', route + 'login', credentials)).status, 200);
});
