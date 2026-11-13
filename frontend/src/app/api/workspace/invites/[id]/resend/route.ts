import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import { isInviteId } from '@/lib/appOrigin';

/** Renew an invite for another 7 days (owners only; enforced by the backend). */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isInviteId(id)) {
    return NextResponse.json({ success: false, error: 'Invite not found.' }, { status: 404 });
  }

  try {
    const backendRes = await fetchBackend(`/api/workspace/invites/${id}/resend`, { method: 'POST' });
    const data = await backendRes.json();
    return NextResponse.json(
      backendRes.ok
        ? data
        : { success: false, error: data.detail || 'Could not renew the invite.', retryAfter: data.retry_after },
      { status: backendRes.status }
    );
  } catch (error) {
    console.error('BFF POST /workspace/invites/[id]/resend error:', error);
    return NextResponse.json({ success: false, error: 'Could not renew the invite.' }, { status: 502 });
  }
}
