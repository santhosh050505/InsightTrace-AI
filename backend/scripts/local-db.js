// Bootstrap entirely new development databases. Existing installations and .env files are never replaced.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const backend = fileURLToPath(new URL('../', import.meta.url));
const local = path.resolve(backend, '../.local');
const data = path.join(local, 'development-cluster');
const configPath = path.join(backend, '.env');
const marker = path.join(local, 'cluster.json');
const bin =
  process.env.PG_BIN || (process.platform === 'win32' ? 'C:/Program Files/PostgreSQL/19/bin' : '');
const port = 55439;
function run(exe, args, input) {
  const result = spawnSync(path.join(bin, exe), args, {
    input,
    encoding: 'utf8',
    windowsHide: true,
    stdio: exe === 'pg_ctl' ? 'ignore' : 'pipe',
  });
  if (result.error || result.status !== 0)
    throw new Error(
      exe + ' failed. ' + (result.stderr || result.error?.message || 'Check the cluster log.'),
    );
}
const start = () => run('pg_ctl', ['-D', data, '-l', path.join(local, 'postgres.log'), '-w', 'start']);
async function setup() {
  if (existsSync(marker)) {
    const status = spawnSync(path.join(bin, 'pg_ctl'), ['-D', data, 'status'], {
      windowsHide: true,
      stdio: 'ignore',
    });
    if (status.status === 3) start();
    else if (status.status !== 0)
      throw new Error('Could not verify the managed PostgreSQL cluster status.');
    console.log('Development cluster available on port', port);
    return;
  }
  if (existsSync(data) || existsSync(configPath))
    throw new Error('Existing configuration detected. Use the manual setup instructions.');
  mkdirSync(local, { recursive: true, mode: 0o700 });
  const secret = () => randomBytes(32).toString('hex');
  const admin = secret();
  const pwfile = path.join(local, 'init-password');
  writeFileSync(pwfile, admin + '\n', { flag: 'wx', mode: 0o600 });
  try {
    run('initdb', [
      '-D',
      data,
      '-U',
      'cluster_admin',
      '-A',
      'scram-sha-256',
      '--pwfile=' + pwfile,
      '-E',
      'UTF8',
      '--locale=C',
    ]);
  } finally {
    unlinkSync(pwfile);
  }
  writeFileSync(
    path.join(data, 'postgresql.conf'),
    "\nlisten_addresses = '127.0.0.1'\nport = " + port + '\n',
    { flag: 'a' },
  );
  start();
  const client = new pg.Client({
    host: '127.0.0.1',
    port,
    user: 'cluster_admin',
    password: admin,
    database: 'postgres',
  });
  await client.connect();
  const env = {};
  try {
    for (const [role, db, key] of [
      ['insighttrace_app', 'insighttrace_dev', 'DATABASE_URL'],
      ['insighttrace_test', 'insighttrace_test', 'TEST_DATABASE_URL'],
      ['fashionkart_owner', 'fashionkart', 'DEMO_SETUP_URL'],
    ]) {
      const password = secret();
      await client.query(
        'CREATE ROLE ' + role + " LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '" + password + "'",
      );
      await client.query('CREATE DATABASE ' + db + ' OWNER ' + role);
      await client.query('REVOKE ALL ON DATABASE ' + db + ' FROM PUBLIC');
      env[key] = 'postgresql://' + role + ':' + password + '@127.0.0.1:' + port + '/' + db;
    }
    const reader = secret();
    await client.query("CREATE ROLE fashionkart_reader LOGIN PASSWORD '" + reader + "'");
    await client.query('GRANT CONNECT ON DATABASE fashionkart TO fashionkart_reader');
    env.DEMO_SOURCE_URL =
      'postgresql://fashionkart_reader:' + reader + '@127.0.0.1:' + port + '/fashionkart';
    const setupEnv = 'DEMO_SETUP_URL=' + env.DEMO_SETUP_URL + '\n';
    delete env.DEMO_SETUP_URL;
    writeFileSync(path.join(local, 'source-setup.env'), setupEnv, { flag: 'wx', mode: 0o600 });
    writeFileSync(
      configPath,
      Object.entries({ ...env, AI_PROVIDER: 'ollama', AI_MODEL: 'qwen3:4b' })
        .map(([k, v]) => k + '=' + v)
        .join('\n') + '\n',
      { flag: 'wx', mode: 0o600 },
    );
    writeFileSync(marker, JSON.stringify({ port, user: 'cluster_admin', password: admin }), {
      flag: 'wx',
      mode: 0o600,
    });
    console.log('Created restricted development, test and FashionKart databases on loopback port', port);
  } finally {
    await client.end();
  }
}
await setup();
