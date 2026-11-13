import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import {
  getAppOrigin,
  isInviteId,
  OAUTH_STATE_COOKIE,
  RETURN_TO_COOKIE,
  GOOGLE_CALLBACK_PATH,
} from '@/lib/appOrigin';

/**
 * Step 1 of Google sign-in: send the browser to Google's account picker.
 * A random `state` is stored in a short-lived cookie and checked in the callback,
 * so a login can only complete in the browser that started it (CSRF protection).
 *
 * `?invite=<id>` (from the /join page) remembers that invite page, so the callback
 * can return there. Only a well-formed invite id is accepted; nothing else is stored.
 */
export async function GET(req: NextRequest) {
  const origin = getAppOrigin(req);
  const state = crypto.randomUUID() + crypto.randomUUID();
  const inviteId = req.nextUrl.searchParams.get('invite');

  try {
    const backendRes = await fetchBackend('/api/auth/google/authorize-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ redirect_uri: `${origin}${GOOGLE_CALLBACK_PATH}`, state }),
    });

    if (!backendRes.ok) {
      const data = await backendRes.json().catch(() => ({}));
      const code =
        backendRes.status === 429
          ? 'rate_limited'
          : data.detail === 'google_not_configured'
            ? 'google_not_configured'
            : 'google_failed';
      return NextResponse.redirect(`${origin}/login?error=${code}`);
    }

    const { url } = await backendRes.json();
    const response = NextResponse.redirect(url);
    response.cookies.set(OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      secure: origin.startsWith('https://'),
      sameSite: 'lax',
      path: '/api/auth',
      maxAge: 10 * 60, // 10 minutes to finish signing in
    });
    if (isInviteId(inviteId)) {
      response.cookies.set(RETURN_TO_COOKIE, `/join/${inviteId}`, {
        httpOnly: true,
        secure: origin.startsWith('https://'),
        sameSite: 'lax',
        path: '/api/auth',
        maxAge: 10 * 60,
      });
    } else {
      // Plain sign-in: drop any leftover bookmark from an abandoned invite sign-in.
      response.cookies.delete({ name: RETURN_TO_COOKIE, path: '/api/auth' });
    }
    return response;
  } catch (error) {
    console.error('BFF Google sign-in start error:', error);
    return NextResponse.redirect(`${origin}/login?error=google_failed`);
  }
}
