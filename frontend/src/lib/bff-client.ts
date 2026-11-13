import { cookies, headers as requestHeaders } from 'next/headers';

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
  let visitorIp: string | undefined;

  try {
    const cookieStore = await cookies();
    sessionToken = cookieStore.get(COOKIE_NAME)?.value;

    // The visitor's real IP, so the backend can rate-limit signed-out requests per visitor
    // (otherwise every request would look like it came from this Next.js server).
    // Cloudflare sets CF-Connecting-IP; the others cover running without the tunnel.
    const incoming = await requestHeaders();
    visitorIp =
      incoming.get('cf-connecting-ip') ||
      incoming.get('x-forwarded-for')?.split(',')[0].trim() ||
      incoming.get('x-real-ip') ||
      undefined;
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

  if (visitorIp) {
    headers.set('X-Forwarded-For', visitorIp);
  }

  const targetUrl = `${BACKEND_URL.replace(/\/$/, '')}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  return await fetch(targetUrl, {
    ...options,
    headers,
    cache: 'no-store',
  });
}
