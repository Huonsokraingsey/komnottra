import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';

/** Pending invites for the signed-in user's email (shown during onboarding). */
export async function GET() {
  try {
    const backendRes = await fetchBackend('/api/workspace/invites/mine', { method: 'GET' });
    const data = await backendRes.json();
    return NextResponse.json(data, { status: backendRes.status });
  } catch (error) {
    console.error('BFF GET /workspace/invites/mine error:', error);
    return NextResponse.json({ success: false, error: 'Failed to load invites.' }, { status: 502 });
  }
}
