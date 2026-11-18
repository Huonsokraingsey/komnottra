import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import { relay } from '@/lib/bffRelay';

/** Each paid plan and what paying for it today would cost and cover. */
export async function GET() {
  try {
    const backendRes = await fetchBackend('/api/billing/options', { method: 'GET' });
    return relay(await backendRes.json(), backendRes.status, 'Failed to load plans.');
  } catch (error) {
    console.error('BFF GET /billing/options error:', error);
    return NextResponse.json({ success: false, error: 'Failed to load plans.' }, { status: 502 });
  }
}
