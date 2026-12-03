import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, integration } from './fixture.js';
import { query } from '../src/db/query.js';
import { measuredCall } from '../src/ai/budget.js';
import { z } from 'zod';
test(
  'server enforces the persisted daily cap before provider dispatch',
  { skip: !integration },
  async (t) => {
    const { workspace } = await fixture(t);
    const previous = process.env.AI_MAX_DAILY_GENERATION_CALLS;
    try {
      process.env.AI_MAX_DAILY_GENERATION_CALLS = '1';
      // Expire the synthetic reservation within this test's own row on completion.
      const r = await query(
        "INSERT INTO ai_usage(workspace_id,purpose,status) VALUES($1,'test reservation','failed') RETURNING id",
        [workspace.id],
      );
      try {
        await assert.rejects(
          measuredCall(workspace.id, 'test', { schema: z.object({}), instruction: 'test', data: {} }),
          { status: 429 },
        );
      } finally {
        await query(
          "UPDATE ai_usage SET created_at=now()-interval '2 days' WHERE id=$1 AND workspace_id=$2",
          [r.rows[0].id, workspace.id],
        );
      }
    } finally {
      if (previous) process.env.AI_MAX_DAILY_GENERATION_CALLS = previous;
      else delete process.env.AI_MAX_DAILY_GENERATION_CALLS;
    }
  },
);
test(
  'separate accounts cannot obtain source keys, records, incidents or reports from another workspace',
  { skip: !integration },
  async (t) => {
    const { api, workspace, request, credentials } = await fixture(t);
    const source = (await api('POST', '/synthetic', { scenario: 'payment-spike' })).body.source;
    const { body: other } = await request('POST', '/api/v1/auth/register', {
      ...credentials,
      email: 'isolated-' + credentials.email,
    });
    const otherWorkspace = (
      await request('POST', '/api/v1/workspaces', { name: 'Second account' }, other.token)
    ).body;
    const otherPath = '/api/v1/workspaces/' + otherWorkspace.id;
    assert.equal((await request('GET', otherPath + '/sources', undefined, other.token)).status, 200);
    const login = (await request('POST', '/api/v1/auth/login', credentials)).body;
    assert.equal((await request('GET', otherPath + '/sources', undefined, login.token)).status, 404);
    assert.equal(
      (await request('GET', otherPath + '/sources/' + source.id + '/history', undefined, other.token))
        .status,
      404,
    );
    assert.equal(
      (
        await request(
          'POST',
          '/api/v1/workspaces',
          { name: 'Invalid', owner_id: workspace.owner_id },
          other.token,
        )
      ).status,
      400,
    );
    const listing = await request('GET', '/api/v1/workspaces', undefined, other.token);
    assert.deepEqual(
      listing.body.map((w) => w.id),
      [otherWorkspace.id],
    );
    for (const path of [
      '/metrics',
      '/feedback',
      '/anomalies',
      '/investigations',
      '/sources/' + source.id + '/keys',
      '/search?q=UPI',
    ]) {
      assert.equal(
        (await request('GET', '/api/v1/workspaces/' + workspace.id + path, undefined, other.token))
          .status,
        404,
      );
    }
  },
);
test('guest mutations and public registration are rejected', { skip: !integration }, async (t) => {
  const { request, workspace, token, api } = await fixture(t);
  const source = (await api('POST', '/sources', { name: 'Guest guard fixture' })).body;
  const previous = process.env.PUBLIC_DEMO;
  try {
    process.env.PUBLIC_DEMO = 'true';
    await query('UPDATE users SET demo=true WHERE id=$1', [workspace.owner_id]);
    for (const [path, body] of [
      ['/sources', { name: 'new' }],
      ['/sources/' + source.id + '/keys', {}],
      ['/sources/' + source.id + '/csv/import', {}],
      ['/sources/' + source.id + '/sync', {}],
      ['/feedback/classify', {}],
      ['/anomalies/detect', {}],
      ['/synthetic', { scenario: 'normal' }],
    ]) {
      assert.equal(
        (await request('POST', '/api/v1/workspaces/' + workspace.id + path, body, token)).status,
        403,
      );
    }
    assert.equal((await api('PATCH', '/settings', {})).status, 403);
    assert.equal(
      (await api('DELETE', '/sources/' + source.id, { confirmName: source.name })).status,
      403,
    );
    assert.equal((await request('POST', '/api/v1/workspaces', { name: 'guest' }, token)).status, 403);
    assert.equal(
      (
        await request('POST', '/api/v1/auth/register', {
          email: 'guest@example.test',
          password: 'disallowed-password',
        })
      ).status,
      403,
    );
  } finally {
    if (previous) process.env.PUBLIC_DEMO = previous;
    else delete process.env.PUBLIC_DEMO;
  }
});
