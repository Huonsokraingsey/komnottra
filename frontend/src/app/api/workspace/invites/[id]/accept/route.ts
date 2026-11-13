import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import { relay } from '@/lib/bffRelay';
import { isInviteId } from '@/lib/appOrigin';

/** Join the invited workspace; the backend also makes it the user's current one. */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isInviteId(id)) {
    return NextResponse.json({ success: false, error: "This invite doesn't exist." }, { status: 404 });
  }

  try {
    const backendRes = await fetchBackend(`/api/workspace/invites/${id}/accept`, { method: 'POST' });
    const data = await backendRes.json();
    return relay(data, backendRes.status, 'Could not join the workspace.');
  } catch (error) {
    console.error('BFF POST /workspace/invites/[id]/accept error:', error);
    return NextResponse.json({ success: false, error: 'Could not join the workspace.' }, { status: 502 });
  }
}
