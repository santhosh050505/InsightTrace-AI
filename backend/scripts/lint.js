import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../../', import.meta.url));
function check(dir) {
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, item.name);
    if (item.isDirectory()) check(file);
    else if (
      item.name.endsWith('.js') &&
      spawnSync(process.execPath, ['--check', file], { stdio: 'inherit' }).status !== 0
    )
      process.exitCode = 1;
  }
}
for (const dir of ['backend/src', 'backend/scripts', 'backend/tests', 'demo', 'frontend/src'])
  check(path.join(root, dir));
