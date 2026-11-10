import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';

// Response shape the UI relies on: { authenticated: boolean, user: User | null }
const loggedOut = () => NextResponse.json({ success: true, authenticated: false, user: null });

export async function GET() {
  try {
    const backendRes = await fetchBackend('/api/auth/me', {
      method: 'GET',
    });

    if (!backendRes.ok) {
      return loggedOut();
    }

    const data = await backendRes.json();
    const user = data?.user ?? null;
    return NextResponse.json({ success: true, authenticated: Boolean(user), user });
  } catch (error: any) {
    console.error('BFF /me error:', error);
    return loggedOut();
  }
}
