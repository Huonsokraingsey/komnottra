/**
 * Sends JSON to one of our /api routes. Throws with the server's reason
 * (the BFF puts it in `error`) when the request is refused.
 */
export async function sendJson(url: string, method: 'POST' | 'PATCH' | 'DELETE', body: unknown = {}) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}
