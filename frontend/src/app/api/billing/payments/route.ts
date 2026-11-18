import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import { relay } from '@/lib/bffRelay';

/** The signed-in person's payments, newest first. */
export async function GET() {
  try {
    const backendRes = await fetchBackend('/api/billing/payments', { method: 'GET' });
    return relay(await backendRes.json(), backendRes.status, 'Failed to load payments.');
  } catch (error) {
    console.error('BFF GET /billing/payments error:', error);
    return NextResponse.json({ success: false, error: 'Failed to load payments.' }, { status: 502 });
  }
}
