import type { NextRequest } from 'next/server';

/**
 * Public origin of the app (e.g. https://app.example.com), used to build the Google
 * OAuth redirect URI and post-login redirects. Set APP_URL in production; behind a
 * proxy/tunnel the request's own URL is the internal address, not the public one.
 */
export function getAppOrigin(req: NextRequest): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/$/, '');

  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || req.nextUrl.host;
  const proto = req.headers.get('x-forwarded-proto') || req.nextUrl.protocol.replace(':', '');
  return `${proto}://${host}`;
}

export const OAUTH_STATE_COOKIE = 'komnottra_oauth_state';
export const GOOGLE_CALLBACK_PATH = '/api/auth/callback/google';

/** Remembers which invite page to return to after Google sign-in (one use, 10 minutes). */
export const RETURN_TO_COOKIE = 'komnottra_return_to';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True for a well-formed id (a UUID). Anything else is rejected before it reaches the backend. */
export function isUuid(value: string | null | undefined): value is string {
  return !!value && UUID_RE.test(value);
}

/** True for a well-formed invite id (a UUID). */
export const isInviteId = isUuid;

/**
 * Where to send the user after sign-in. Only an invite page on this site is allowed;
 * anything else (other websites, `//evil.com`, `/\evil.com`, `javascript:`) falls back to /home.
 */
export function safeReturnPath(value: string | undefined): string {
  const match = value?.match(/^\/join\/([^/?#]+)$/);
  return match && isInviteId(match[1]) ? value! : '/home';
}
