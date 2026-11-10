import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import { isInviteId } from '@/lib/appOrigin';

/** Join the invited workspace. Forwards the refreshed session cookie to the browser. */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isInviteId(id)) {
    return NextResponse.json({ success: false, error: "This invite doesn't exist." }, { status: 404 });
  }

  try {
    const backendRes = await fetchBackend(`/api/workspace/invites/${id}/accept`, { method: 'POST' });
    const data = await backendRes.json();
    const response = NextResponse.json(
      backendRes.ok ? data : { success: false, error: data.detail || 'Could not join the workspace.' },
      { status: backendRes.status }
    );
    for (const cookie of backendRes.headers.getSetCookie()) {
      response.headers.append('set-cookie', cookie);
    }
    return response;
  } catch (error) {
    console.error('BFF POST /workspace/invites/[id]/accept error:', error);
    return NextResponse.json({ success: false, error: 'Could not join the workspace.' }, { status: 502 });
  }
}
