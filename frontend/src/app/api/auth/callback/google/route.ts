import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import {
  getAppOrigin,
  safeReturnPath,
  OAUTH_STATE_COOKIE,
  RETURN_TO_COOKIE,
  GOOGLE_CALLBACK_PATH,
} from '@/lib/appOrigin';

/**
 * Step 2 of Google sign-in: Google redirects back here with a one-time `code`.
 * Verify `state`, let FastAPI exchange the code and create the session, then
 * forward FastAPI's session cookie to the browser. Go back to the invite page
 * the user started from (if any), otherwise to the dashboard.
 */
export async function GET(req: NextRequest) {
  const origin = getAppOrigin(req);
  const params = req.nextUrl.searchParams;
  const code = params.get('code');
  const state = params.get('state');
  const expectedState = req.cookies.get(OAUTH_STATE_COOKIE)?.value;
  const returnPath = safeReturnPath(req.cookies.get(RETURN_TO_COOKIE)?.value);

  // Both sign-in cookies are single-use: clear them whether sign-in worked or not.
  const clearSignInCookies = (res: NextResponse) => {
    res.cookies.delete({ name: OAUTH_STATE_COOKIE, path: '/api/auth' });
    res.cookies.delete({ name: RETURN_TO_COOKIE, path: '/api/auth' });
    return res;
  };

  const fail = (reason: string) =>
    clearSignInCookies(NextResponse.redirect(`${origin}/login?error=${reason}`));

  if (params.get('error')) return fail('google_cancelled'); // user closed/denied the Google screen
  if (!code || !state || !expectedState || state !== expectedState) return fail('google_state_mismatch');

  try {
    const backendRes = await fetchBackend('/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, redirect_uri: `${origin}${GOOGLE_CALLBACK_PATH}` }),
    });

    if (!backendRes.ok) {
      const data = await backendRes.json().catch(() => ({}));
      if (backendRes.status === 429) return fail('rate_limited');
      return fail(typeof data.detail === 'string' ? data.detail : 'google_failed');
    }

    const response = clearSignInCookies(NextResponse.redirect(`${origin}${returnPath}`));
    for (const cookie of backendRes.headers.getSetCookie()) {
      response.headers.append('set-cookie', cookie);
    }
    return response;
  } catch (error) {
    console.error('BFF Google callback error:', error);
    return fail('google_failed');
  }
}
