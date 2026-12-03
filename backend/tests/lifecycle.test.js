import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import '../src/config/env.js';

test(
  'server serves a live database request and drains connections on shutdown',
  { skip: !process.env.TEST_DATABASE_URL, timeout: 12000 },
  async (t) => {
    const reservation = createServer();
    reservation.listen(0, '127.0.0.1');
    await once(reservation, 'listening');
    const { port } = reservation.address();
    await new Promise((resolve) => reservation.close(resolve));
    // Windows does not deliver Unix SIGTERM to JS. Dispatch that event through IPC
    // there so the same installed shutdown listener and pool cleanup are exercised.
    const harness =
      "import './src/server.js'; process.on('message',()=>{process.disconnect();process.emit('SIGTERM')});";
    const child = spawn(process.execPath, ['--input-type=module', '-e', harness], {
      cwd: fileURLToPath(new URL('../', import.meta.url)),
      windowsHide: true,
      env: {
        ...process.env,
        PORT: String(port),
        NODE_ENV: 'test',
        DATABASE_URL: process.env.TEST_DATABASE_URL,
      },
      stdio: ['ignore', 'pipe', 'ignore', 'ipc'],
    });
    t.after(() => {
      if (child.exitCode === null && child.signalCode === null) child.kill();
    });
    const exited = once(child, 'exit');
    await Promise.race([
      once(child.stdout, 'data'),
      exited.then(() => {
        throw Error('Server exited before readiness');
      }),
    ]);
    const res = await fetch('http://127.0.0.1:' + port + '/api/health/db');
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'ok' });
    if (process.platform === 'win32') child.send('shutdown');
    else {
      child.disconnect();
      child.kill('SIGTERM');
    }
    assert.equal((await exited)[0], 0);
    await assert.rejects(fetch('http://127.0.0.1:' + port + '/api/health'));
  },
);
