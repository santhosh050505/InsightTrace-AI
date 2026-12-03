import '../src/config/env.js';
import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { transaction } from '../src/db/query.js';
import { closeDatabasePool } from '../src/db/pool.js';
export async function migrate() {
  const dir = new URL('../migrations/', import.meta.url);
  await transaction(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(40573001)');
    await db.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz DEFAULT now())',
    );
    for (const name of (await readdir(dir)).filter((n) => /^\d+_[\w-]+\.sql$/.test(n)).sort()) {
      const sql = await readFile(new URL(name, dir), 'utf8');
      const checksum = createHash('sha256').update(sql).digest('hex');
      const { rows } = await db.query('SELECT checksum FROM schema_migrations WHERE name=$1', [name]);
      if (rows[0]?.checksum === checksum) continue;
      if (rows.length) throw new Error('Applied migration changed: ' + name);
      await db.query(sql);
      await db.query('INSERT INTO schema_migrations(name,checksum) VALUES($1,$2)', [name, checksum]);
      console.log('Applied', name);
    }
  });
}
if (
  process.argv[1] &&
  import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href
) {
  try {
    await migrate();
  } finally {
    await closeDatabasePool();
  }
}
