import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import { relay } from '@/lib/bffRelay';

/** Work in another workspace the user belongs to. */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const backendRes = await fetchBackend('/api/workspace/switch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspaceId: body?.workspaceId }),
    });
    const data = await backendRes.json();
    return relay(data, backendRes.status, 'Failed to switch workspace.');
  } catch (error) {
    console.error('BFF POST /workspace/switch error:', error);
    return NextResponse.json({ success: false, error: 'Failed to switch workspace.' }, { status: 502 });
  }
}
