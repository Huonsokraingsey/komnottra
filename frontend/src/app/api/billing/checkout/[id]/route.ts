import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import { relay } from '@/lib/bffRelay';
import { isUuid } from '@/lib/appOrigin';

/** Where a payment stands (the waiting screen polls this). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json({ success: false, error: 'Payment not found.' }, { status: 404 });
  }
  try {
    const backendRes = await fetchBackend(`/api/billing/checkout/${id}`, { method: 'GET' });
    return relay(await backendRes.json(), backendRes.status, 'Could not check the payment.');
  } catch (error) {
    console.error('BFF GET /billing/checkout/[id] error:', error);
    return NextResponse.json({ success: false, error: 'Could not check the payment.' }, { status: 502 });
  }
}
