const base = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:3001').replace(/\/$/, '');
export async function request(path, { method = 'GET', body, token, signal } = {}) {
  let response;
  const timeout = AbortSignal.timeout(
    path.startsWith('/workspaces/') && path.endsWith('/feedback/classify') ? 360000 : 30000,
  );
  try {
    response = await fetch(base + '/api/v1' + path, {
      method,
      signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error(
      timeout.aborted
        ? 'The request timed out. Check the current status before retrying.'
        : 'Cannot reach the API. Check your connection and retry.',
    );
  }
  const result = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const e = new Error(
      [result?.error?.message || 'The API is unavailable.', result?.error?.fields?.join(', ')]
        .filter(Boolean)
        .join(' '),
    );
    e.status = response.status;
    throw e;
  }
  if (response.status !== 204 && result === null)
    throw new Error('The API returned an unreadable response.');
  return result;
}
export const params = (object) =>
  new URLSearchParams(Object.entries(object).filter(([, v]) => v !== '' && v != null)).toString();
