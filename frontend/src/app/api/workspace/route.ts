import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import { relay } from '@/lib/bffRelay';

export async function GET() {
  try {
    const backendRes = await fetchBackend('/api/workspace', {
      method: 'GET',
    });

    const data = await backendRes.json();
    return relay(data, backendRes.status, 'Failed to load workspace settings.');
  } catch (error: any) {
    console.error('BFF GET /workspace error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch workspace settings.' },
      { status: 502 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const backendRes = await fetchBackend('/api/workspace', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const data = await backendRes.json();
    return relay(data, backendRes.status, 'Failed to update workspace settings.');
  } catch (error: any) {
    console.error('BFF PATCH /workspace error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to update workspace settings.' },
      { status: 502 }
    );
  }
}

/** Deletes the current workspace (plan owner only, with its name typed to confirm). */
export async function DELETE(req: NextRequest) {
  try {
    const body = await req.json();
    const backendRes = await fetchBackend('/api/workspace', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmName: body?.confirmName }),
    });
    const data = await backendRes.json();
    return relay(data, backendRes.status, 'Failed to delete the workspace.');
  } catch (error) {
    console.error('BFF DELETE /workspace error:', error);
    return NextResponse.json({ success: false, error: 'Failed to delete the workspace.' }, { status: 502 });
  }
}
