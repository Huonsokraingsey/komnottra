import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import { relay } from '@/lib/bffRelay';
import { isUuid } from '@/lib/appOrigin';

/** Deletes some of your unsubmitted scans. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const ids = Array.isArray(body?.ids) ? body.ids.filter((id: unknown) => typeof id === 'string' && isUuid(id)) : [];
  if (ids.length === 0) {
    return NextResponse.json({ success: false, error: 'No scans chosen.' }, { status: 400 });
  }
  try {
    const backendRes = await fetchBackend('/api/receipts/drafts/discard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
    return relay(await backendRes.json(), backendRes.status, 'Failed to remove the scans.');
  } catch (error) {
    console.error('BFF POST /receipts/drafts/discard error:', error);
    return NextResponse.json({ success: false, error: 'Failed to remove the scans.' }, { status: 502 });
  }
}
