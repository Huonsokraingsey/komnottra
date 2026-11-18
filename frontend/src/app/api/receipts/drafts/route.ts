import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import { relay } from '@/lib/bffRelay';

/** The signed-in person's scanned receipts that aren't submitted yet (this workspace). */
export async function GET() {
  try {
    const backendRes = await fetchBackend('/api/receipts/drafts', { method: 'GET' });
    return relay(await backendRes.json(), backendRes.status, 'Failed to load your scans.');
  } catch (error) {
    console.error('BFF GET /receipts/drafts error:', error);
    return NextResponse.json({ success: false, error: 'Failed to load your scans.' }, { status: 502 });
  }
}
