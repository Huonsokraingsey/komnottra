import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';

/** This month's receipts and team seats against the workspace plan. */
export async function GET() {
  try {
    const backendRes = await fetchBackend('/api/workspace/usage', { method: 'GET' });
    const data = await backendRes.json();
    if (!backendRes.ok) {
      return NextResponse.json(
        { success: false, error: typeof data.detail === 'string' ? data.detail : 'Failed to load usage.' },
        { status: backendRes.status }
      );
    }
    return NextResponse.json(data, { status: backendRes.status });
  } catch (error) {
    console.error('BFF GET /workspace/usage error:', error);
    return NextResponse.json({ success: false, error: 'Failed to load usage.' }, { status: 502 });
  }
}
