import { Router } from 'express';
import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { z } from 'zod';
import { query } from '../db/query.js';
import { check, route, id } from '../http.js';

const derive = promisify(scrypt);
export const digest = (value) => createHash('sha256').update(value).digest('hex');
async function hashPassword(password, salt, parallelism = 3) {
  return (
    await derive(password, salt, 64, { N: 32768, r: 8, p: parallelism, maxmem: 64 * 1024 * 1024 })
  ).toString('hex');
}
async function encodePassword(password) {
  const salt = randomBytes(16).toString('hex');
  return 'scrypt-v2:' + salt + ':' + (await hashPassword(password, salt));
}
export function limit(max, windowMs) {
  const buckets = new Map();
  const clean = setInterval(() => {
    for (const [key, v] of buckets) if (v.until <= Date.now()) buckets.delete(key);
  }, windowMs);
  clean.unref();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip;
    let b = buckets.get(key);
    if (!b || b.until <= now) {
      b = { until: now + windowMs, count: 0 };
      buckets.set(key, b);
    }
    if (++b.count > max)
      return res
        .status(429)
        .set('Retry-After', String(Math.ceil((b.until - now) / 1000)))
        .json({ error: { message: 'Too many requests. Try again later.' } });
    next();
  };
}
const credentials = z.strictObject({
  email: z
    .email()
    .max(254)
    .transform((s) => s.toLowerCase()),
  password: z.string().min(12).max(128),
});
async function session(res, user) {
  const token = randomBytes(32).toString('hex');
  await query('DELETE FROM sessions WHERE expires_at<=now()');
  await query(
    "INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '8 hours')",
    [digest(token), user.id],
  );
  res
    .set('Cache-Control', 'no-store')
    .json({ token, user: { id: user.id, email: user.email, demo: user.demo } });
}
export const auth = Router();
auth.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
auth.use(['/login', '/register', '/demo'], limit(30, 15 * 60 * 1000));
auth.post(
  '/register',
  route(async (req, res) => {
    check(process.env.PUBLIC_DEMO !== 'true', 403, 'Registration is closed in the public demo.');
    const { email, password } = credentials.parse(req.body);
    const hash = await encodePassword(password);
    const { rows } = await query(
      'INSERT INTO users(email,password_hash) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING id,email,demo',
      [email, hash],
    );
    check(rows.length, 409, 'Account could not be created.');
    await session(res.status(201), rows[0]);
  }),
);
auth.post(
  '/login',
  route(async (req, res) => {
    const { email, password } = credentials.parse(req.body);
    const {
      rows: [user],
    } = await query('SELECT * FROM users WHERE email=$1 AND demo=false', [email]);
    const stored = user?.password_hash || 'scrypt-v2:' + '0'.repeat(32) + ':' + '0'.repeat(128);
    const legacy = !stored.startsWith('scrypt-v2:');
    const [salt, hash] = stored.replace(/^scrypt-v2:/, '').split(':');
    const valid = timingSafeEqual(
      Buffer.from(await hashPassword(password, salt, legacy ? 1 : 3), 'hex'),
      Buffer.from(hash, 'hex'),
    );
    if (legacy && !valid) await hashPassword(password, salt, 2);
    check(user && valid, 401, 'Email or password is incorrect.');
    if (legacy) {
      await query('UPDATE users SET password_hash=$1 WHERE id=$2 AND password_hash=$3', [
        await encodePassword(password),
        user.id,
        stored,
      ]);
    }
    await session(res, user);
  }),
);
auth.post(
  '/demo',
  route(async (req, res) => {
    check(
      process.env.PUBLIC_DEMO === 'true' || process.env.NODE_ENV !== 'production',
      404,
      'Demo access is disabled.',
    );
    const {
      rows: [user],
    } = await query('SELECT id,email,demo FROM users WHERE demo=true ORDER BY created_at LIMIT 1');
    check(user, 503, 'Synthetic demo has not been provisioned.');
    await session(res, user);
  }),
);
export const authenticated = (req, res, next) =>
  route(async () => {
    const token = req.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    check(token, 401, 'Sign in to continue.');
    req.sessionHash = digest(token);
    const {
      rows: [user],
    } = await query(
      'SELECT u.id,u.demo FROM sessions s JOIN users u ON u.id=s.user_id WHERE token_hash=$1 AND expires_at>now()',
      [req.sessionHash],
    );
    check(user, 401, 'Session expired. Sign in again.');
    req.user = user;
    res.set('Cache-Control', 'no-store');
    next();
  })(req, res, next);
auth.post(
  '/logout',
  authenticated,
  route(async (req, res) => {
    await query('DELETE FROM sessions WHERE token_hash=$1', [req.sessionHash]);
    res.sendStatus(204);
  }),
);
export const writable = (req, res, next) =>
  req.user.demo ? res.status(403).json({ error: { message: 'Demo workspace is read-only.' } }) : next();
export const workspaces = Router();
workspaces.use(authenticated);
workspaces.get(
  '/',
  route(async (req, res) =>
    res.json(
      (await query('SELECT * FROM workspaces WHERE owner_id=$1 ORDER BY created_at,id', [req.user.id]))
        .rows,
    ),
  ),
);
const name = z.string().trim().min(1).max(80);
const timezone = z
  .string()
  .max(80)
  .refine((v) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: v });
      return true;
    } catch {
      return false;
    }
  });
const settings = z.strictObject({
  name,
  timezone,
  currency: z.enum(['INR', 'USD', 'EUR', 'GBP']),
  threshold: z.number().positive().max(5),
  min_sample: z.int().min(1).max(10000),
});
workspaces.post(
  '/',
  writable,
  route(async (req, res) => {
    const w = settings
      .pick({ name: true, timezone: true, currency: true })
      .parse({ timezone: 'Asia/Kolkata', currency: 'INR', ...req.body });
    res
      .status(201)
      .json(
        (
          await query(
            'INSERT INTO workspaces(owner_id,name,timezone,currency) VALUES($1,$2,$3,$4) RETURNING *',
            [req.user.id, w.name, w.timezone, w.currency],
          )
        ).rows[0],
      );
  }),
);
workspaces.use('/:wid', (req, res, next) =>
  route(async () => {
    const {
      rows: [w],
    } = await query('SELECT * FROM workspaces WHERE id=$1 AND owner_id=$2', [
      id.parse(req.params.wid),
      req.user.id,
    ]);
    check(w, 404, 'Workspace not found.');
    req.workspace = w;
    next();
  })(req, res, next),
);
workspaces.patch(
  '/:wid/settings',
  writable,
  route(async (req, res) => {
    const v = settings.omit({ currency: true }).parse(req.body);
    res.json(
      (
        await query(
          'UPDATE workspaces SET name=$2,timezone=$3,threshold=$4,min_sample=$5 WHERE id=$1 RETURNING *',
          [req.workspace.id, v.name, v.timezone, v.threshold, v.min_sample],
        )
      ).rows[0],
    );
  }),
);
