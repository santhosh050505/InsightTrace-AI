import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';
test('origin allowlist, headers, body size, invalid JSON and authentication', async () => {
  const ok = await request(app).get('/api/health').expect(200);
  assert.ok(ok.headers['x-content-type-options']);
  assert.equal(ok.headers['x-powered-by'], undefined);
  await request(app).get('/api/health').set('Origin', 'https://untrusted.example').expect(403);
  await request(app)
    .get('/api/health')
    .set('Origin', 'http://localhost:5173')
    .expect('Access-Control-Allow-Origin', 'http://localhost:5173');
  await request(app)
    .post('/api/v1/auth/login')
    .send({ data: 'x'.repeat(105000) })
    .expect(413);
  await request(app)
    .post('/api/v1/auth/login')
    .set('Content-Type', 'application/json')
    .send('{')
    .expect(400);
  await request(app).get('/api/v1/workspaces').expect(401);
});
test('unavailable database fails safely and process health remains available', async () => {
  const before = process.env.DATABASE_URL;
  process.env.DATABASE_URL = 'postgres://fixture:fixture@127.0.0.1:1/unavailable';
  try {
    await request(app).get('/api/health/db').expect(503, { status: 'unavailable' });
    await request(app).get('/api/health').expect(200);
  } finally {
    if (before) process.env.DATABASE_URL = before;
    else delete process.env.DATABASE_URL;
    await (await import('../src/db/pool.js')).closeDatabasePool();
  }
});
test('authentication endpoints enforce the request cap and return a retry interval', async () => {
  for (let i = 0; i < 30; i++) await request(app).post('/api/v1/auth/login').send({}).expect(400);
  const blocked = await request(app).post('/api/v1/auth/login').send({}).expect(429);
  assert.ok(Number(blocked.headers['retry-after']) > 0);
});
