import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import { relay } from '@/lib/bffRelay';

/** Which of the plan owner's workspaces stay active when the plan doesn't cover them all. */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const backendRes = await fetchBackend('/api/workspace/active', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspaceIds: body?.workspaceIds }),
    });
    const data = await backendRes.json();
    return relay(data, backendRes.status, 'Failed to update active workspaces.');
  } catch (error) {
    console.error('BFF POST /workspace/active error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update active workspaces.' }, { status: 502 });
  }
}
