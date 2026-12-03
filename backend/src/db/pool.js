import { Pool } from 'pg';

let pool;
let jobPool;

function readIntegerSetting(environment, name, defaultValue, minimum, maximum) {
  const rawValue = environment[name];
  if (rawValue === undefined || rawValue.trim() === '') return defaultValue;

  const value = Number(rawValue);
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${name} must be an integer between ${minimum} and ${maximum}.`);
  }
  return value;
}

function parseDatabaseUrl(environment) {
  const rawUrl = environment.DATABASE_URL?.trim();
  if (!rawUrl) throw new Error('DATABASE_URL is required.');

  let databaseUrl;
  try {
    databaseUrl = new URL(rawUrl);
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL.');
  }

  if (!['postgres:', 'postgresql:'].includes(databaseUrl.protocol)) {
    throw new Error('DATABASE_URL must use the PostgreSQL protocol.');
  }

  const database = decodeURIComponent(databaseUrl.pathname.slice(1));
  const user = decodeURIComponent(databaseUrl.username);
  const password = decodeURIComponent(databaseUrl.password);
  if (!databaseUrl.hostname || !database || !user || !password) {
    throw new Error('DATABASE_URL must include a host, database, username, and password.');
  }

  const host = databaseUrl.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  const port = databaseUrl.port ? Number(databaseUrl.port) : 5432;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('DATABASE_URL must use a valid port.');
  }

  return { host, port, database, user, password, isLocal };
}

export function getDatabasePoolConfig(environment = process.env) {
  const database = parseDatabaseUrl(environment);
  return {
    host: database.host,
    port: database.port,
    database: database.database,
    user: database.user,
    password: database.password,
    max: readIntegerSetting(environment, 'DATABASE_POOL_MAX', 5, 1, 20),
    connectionTimeoutMillis: readIntegerSetting(
      environment,
      'DATABASE_CONNECTION_TIMEOUT_MS',
      5000,
      1000,
      30000,
    ),
    idleTimeoutMillis: readIntegerSetting(environment, 'DATABASE_IDLE_TIMEOUT_MS', 10000, 1000, 60000),
    // Remote database connections always verify the server certificate.
    ssl: database.isLocal ? false : { rejectUnauthorized: true },
  };
}

function createPool() {
  return new Pool(getDatabasePoolConfig());
}

export function getDatabasePool() {
  if (!pool) {
    pool = createPool();
    pool.on('error', () => {
      // Do not log driver errors; they can contain host or connection details.
      console.error('An idle database connection encountered an error.');
    });
  }
  return pool;
}

export async function checkDatabaseHealth() {
  try {
    await getDatabasePool().query('SELECT 1');
    return true;
  } catch {
    // Keep connection strings, credentials, and database internals out of logs and API responses.
    console.error('Database health check failed.');
    return false;
  }
}

export async function closeDatabasePool() {
  if (jobPool) {
    const jobs = jobPool;
    jobPool = undefined;
    await jobs.end();
  }
  if (!pool) return;
  const activePool = pool;
  pool = undefined;
  await activePool.end();
}

// Long-lived analysis snapshots must not occupy the short-request pool while
// the provider reserves usage or a browser polls for progress.
export function getJobPool() {
  if (!jobPool) {
    jobPool = new Pool({ ...getDatabasePoolConfig(), max: 2 });
    jobPool.on('error', () => console.error('An idle analysis connection encountered an error.'));
  }
  return jobPool;
}
