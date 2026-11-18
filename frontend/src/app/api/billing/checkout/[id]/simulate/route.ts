import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import { relay } from '@/lib/bffRelay';
import { isUuid } from '@/lib/appOrigin';

/**
 * Local development only: plays the customer's part with the backend's fake payment
 * provider ({ outcome: "pay" | "expire" }). The backend refuses it in production.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const outcome = body?.outcome === 'expire' ? 'expire' : 'pay';
  if (process.env.NODE_ENV === 'production' || !isUuid(id)) {
    return NextResponse.json({ success: false, error: 'Not found.' }, { status: 404 });
  }
  try {
    const backendRes = await fetchBackend(`/api/billing/fake/${id}/${outcome}`, { method: 'POST' });
    return relay(await backendRes.json(), backendRes.status, 'Could not simulate the payment.');
  } catch (error) {
    console.error('BFF POST /billing/checkout/[id]/simulate error:', error);
    return NextResponse.json({ success: false, error: 'Could not simulate the payment.' }, { status: 502 });
  }
}
