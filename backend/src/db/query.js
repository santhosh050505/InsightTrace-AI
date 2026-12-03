import { AsyncLocalStorage } from 'node:async_hooks';
import { getDatabasePool } from './pool.js';
export const snapshot = new AsyncLocalStorage();
export const query = (sql, params) => (snapshot.getStore() || getDatabasePool()).query(sql, params);
export async function transaction(fn, pool = getDatabasePool(), begin = 'BEGIN') {
  const db = await pool.connect();
  try {
    await db.query(begin);
    const value = await fn(db);
    await db.query('COMMIT');
    return value;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}
