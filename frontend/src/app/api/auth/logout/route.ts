import { NextResponse } from 'next/server';
import { fetchBackend, COOKIE_NAME } from '@/lib/bff-client';
import { cookies } from 'next/headers';

export async function POST() {
  try {
    await fetchBackend('/api/auth/logout', { method: 'POST' });
  } catch (e) {
    // Continue deleting cookie locally regardless
  }

  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);

  const response = NextResponse.json({ success: true, message: 'Logged out successfully' });
  response.cookies.delete(COOKIE_NAME);
  return response;
}
