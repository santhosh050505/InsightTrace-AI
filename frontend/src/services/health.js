const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim() || 'http://localhost:3001';

async function getStatus(path) {
  const response = await fetch(`${apiBaseUrl}${path}`, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`Health check returned ${response.status}.`);
  const health = await response.json();
  if (health.status !== 'ok') throw new Error('Health check reported an unavailable service.');
  return health;
}

export function getHealth() {
  return getStatus('/api/health');
}

export function getDatabaseHealth() {
  return getStatus('/api/health/db');
}
