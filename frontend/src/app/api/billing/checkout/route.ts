import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import { relay } from '@/lib/bffRelay';

/** Starts paying for a plan: returns the KHQR to scan. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const plan = typeof body?.plan === 'string' ? body.plan : '';
  if (!/^[A-Z]{1,20}$/.test(plan)) {
    return NextResponse.json({ success: false, error: 'Choose a plan.' }, { status: 400 });
  }
  try {
    const backendRes = await fetchBackend('/api/billing/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plan }),
    });
    return relay(await backendRes.json(), backendRes.status, 'Could not start the payment.');
  } catch (error) {
    console.error('BFF POST /billing/checkout error:', error);
    return NextResponse.json({ success: false, error: 'Could not start the payment.' }, { status: 502 });
  }
}
