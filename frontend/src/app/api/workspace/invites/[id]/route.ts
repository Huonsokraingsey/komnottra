import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import { isInviteId } from '@/lib/appOrigin';

/** Invite details for the /join/<id> page. Works signed in or signed out. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isInviteId(id)) {
    return NextResponse.json({ success: false, error: "This invite doesn't exist." }, { status: 404 });
  }

  try {
    const backendRes = await fetchBackend(`/api/workspace/invites/${id}`, { method: 'GET' });
    const data = await backendRes.json();
    return NextResponse.json(data, { status: backendRes.status });
  } catch (error) {
    console.error('BFF GET /workspace/invites/[id] error:', error);
    return NextResponse.json({ success: false, error: 'Failed to load invite.' }, { status: 502 });
  }
}
