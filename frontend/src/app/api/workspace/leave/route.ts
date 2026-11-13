import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import { relay } from '@/lib/bffRelay';

/** Leaves the current workspace (anyone except its plan owner). */
export async function POST() {
  try {
    const backendRes = await fetchBackend('/api/workspace/leave', { method: 'POST' });
    const data = await backendRes.json();
    return relay(data, backendRes.status, 'Failed to leave the workspace.');
  } catch (error) {
    console.error('BFF POST /workspace/leave error:', error);
    return NextResponse.json({ success: false, error: 'Failed to leave the workspace.' }, { status: 502 });
  }
}
