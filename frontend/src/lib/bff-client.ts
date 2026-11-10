import { cookies } from 'next/headers';

// Server-only: the browser never calls FastAPI directly (BFF pattern), so no NEXT_PUBLIC_ variable.
export const BACKEND_URL = process.env.BACKEND_API_URL || 'http://127.0.0.1:8001';

export const COOKIE_NAME = 'komnottra_session';

/**
 * BFF HTTP Client:
 * Handles service-to-service communication between Next.js BFF and FastAPI Core.
 * Automatically propagates session tokens from browser cookies as Bearer tokens.
 */
export async function fetchBackend(
  endpoint: string,
  options: RequestInit = {}
): Promise<Response> {
  let sessionToken: string | undefined;

  try {
    const cookieStore = await cookies();
    sessionToken = cookieStore.get(COOKIE_NAME)?.value;
  } catch {
    // Context might be outside request (e.g. build time)
  }

  const headers = new Headers(options.headers || {});

  if (sessionToken) {
    if (!headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${sessionToken}`);
    }
    if (!headers.has('Cookie')) {
      headers.set('Cookie', `${COOKIE_NAME}=${sessionToken}`);
    }
  }

  const targetUrl = `${BACKEND_URL.replace(/\/$/, '')}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  return await fetch(targetUrl, {
    ...options,
    headers,
    cache: 'no-store',
  });
}
