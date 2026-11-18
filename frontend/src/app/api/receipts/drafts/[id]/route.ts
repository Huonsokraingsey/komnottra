import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import { relay } from '@/lib/bffRelay';
import { isUuid } from '@/lib/appOrigin';

/** Saves edits to one of your unsubmitted scans. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json({ success: false, error: 'Draft not found.' }, { status: 404 });
  }
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ success: false, error: 'Nothing to save.' }, { status: 400 });
  }
  try {
    const backendRes = await fetchBackend(`/api/receipts/drafts/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return relay(await backendRes.json(), backendRes.status, 'Failed to save your changes.');
  } catch (error) {
    console.error('BFF PATCH /receipts/drafts/[id] error:', error);
    return NextResponse.json({ success: false, error: 'Failed to save your changes.' }, { status: 502 });
  }
}
