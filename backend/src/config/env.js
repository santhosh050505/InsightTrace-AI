import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const backendDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
dotenv.config({ path: path.join(backendDirectory, '.env') });

const port = Number(process.env.PORT || '3001');
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

const allowedOrigins = (process.env.FRONTEND_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const mode = process.env.NODE_ENV || 'development';
if (!['development', 'test', 'production'].includes(mode)) throw new Error('Invalid NODE_ENV.');
if (mode === 'production' && (!process.env.FRONTEND_ORIGINS || !process.env.DATABASE_URL))
  throw new Error('Production requires DATABASE_URL and FRONTEND_ORIGINS.');
for (const origin of allowedOrigins) {
  const url = new URL(origin);
  if (
    url.origin !== origin ||
    !['https:', 'http:'].includes(url.protocol) ||
    (mode === 'production' && url.protocol !== 'https:')
  )
    throw new Error('FRONTEND_ORIGINS must contain explicit allowed origins.');
}
if (mode === 'production' && process.env.PUBLIC_DEMO !== 'true')
  throw new Error('Enable restricted public demo access for hosted mode.');
export const config = { port, allowedOrigins, host: mode === 'production' ? '0.0.0.0' : '127.0.0.1' };
