import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';

/** Invite someone by their Google email (owners only; enforced by the backend). */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const backendRes = await fetchBackend('/api/workspace/invite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: body?.email, role: body?.role }),
    });

    const data = await backendRes.json();
    if (!backendRes.ok) {
      const detail = Array.isArray(data.detail) ? 'Please enter a valid email address.' : data.detail;
      return NextResponse.json(
        { success: false, error: detail || 'Failed to create invite.' },
        { status: backendRes.status }
      );
    }
    return NextResponse.json(data, { status: backendRes.status });
  } catch (error) {
    console.error('BFF POST /workspace/invite error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to create invite.' },
      { status: 502 }
    );
  }
}
