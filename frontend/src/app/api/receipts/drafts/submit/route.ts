import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import { relay } from '@/lib/bffRelay';
import { isUuid } from '@/lib/appOrigin';

/** Sends your scans to the Approvals queue. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const ids = Array.isArray(body?.ids) ? body.ids.filter((id: unknown) => typeof id === 'string' && isUuid(id)) : [];
  if (ids.length === 0) {
    return NextResponse.json({ success: false, error: 'No scans chosen.' }, { status: 400 });
  }
  try {
    const backendRes = await fetchBackend('/api/receipts/drafts/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
    return relay(await backendRes.json(), backendRes.status, 'Failed to submit receipts.');
  } catch (error) {
    console.error('BFF POST /receipts/drafts/submit error:', error);
    return NextResponse.json({ success: false, error: 'Failed to submit receipts.' }, { status: 502 });
  }
}
