import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import { relay } from '@/lib/bffRelay';

/** Creates a workspace on the user's plan and makes it their current one (stored by the backend). */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const backendRes = await fetchBackend('/api/workspace/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await backendRes.json();
    return relay(data, backendRes.status, 'Failed to create workspace.');
  } catch (error) {
    console.error('BFF POST /workspace/create error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to create workspace.' },
      { status: 502 }
    );
  }
}
