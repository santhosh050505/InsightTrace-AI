import assert from 'node:assert/strict';
import { test } from 'node:test';
import { closeDatabasePool, getDatabasePool, getDatabasePoolConfig } from '../src/db/pool.js';

const localUrl = 'postgresql://insighttrace_app:local_password@localhost:5432/insighttrace_ai';

test('requires a PostgreSQL connection URL with credentials', () => {
  assert.throws(() => getDatabasePoolConfig({}), /DATABASE_URL is required/);
  assert.throws(
    () => getDatabasePoolConfig({ DATABASE_URL: 'https://example.com/database' }),
    /PostgreSQL protocol/,
  );
  assert.throws(
    () => getDatabasePoolConfig({ DATABASE_URL: 'postgresql://localhost/database' }),
    /username, and password/,
  );
});

test('builds a bounded local pool configuration with defaults', () => {
  const config = getDatabasePoolConfig({ DATABASE_URL: localUrl });
  assert.equal(config.host, 'localhost');
  assert.equal(config.port, 5432);
  assert.equal(config.database, 'insighttrace_ai');
  assert.equal(config.max, 5);
  assert.equal(config.connectionTimeoutMillis, 5000);
  assert.equal(config.idleTimeoutMillis, 10000);
  assert.equal(config.ssl, false);
});

test('uses verified TLS for remote hosts even if URL query parameters request otherwise', () => {
  const config = getDatabasePoolConfig({
    DATABASE_URL: 'postgresql://app:secret@db.example.test:5432/appdb?sslmode=no-verify',
  });
  assert.deepEqual(config.ssl, { rejectUnauthorized: true });
});

test('rejects invalid pool limits and timeouts', () => {
  assert.throws(
    () => getDatabasePoolConfig({ DATABASE_URL: localUrl, DATABASE_POOL_MAX: '21' }),
    /DATABASE_POOL_MAX/,
  );
  assert.throws(
    () => getDatabasePoolConfig({ DATABASE_URL: localUrl, DATABASE_CONNECTION_TIMEOUT_MS: '500' }),
    /DATABASE_CONNECTION_TIMEOUT_MS/,
  );
});

test('reuses one lazily-created pool and closes it cleanly', async () => {
  const originalUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = localUrl;
  try {
    const firstPool = getDatabasePool();
    assert.equal(getDatabasePool(), firstPool);
    await closeDatabasePool();
  } finally {
    if (originalUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalUrl;
  }
});
