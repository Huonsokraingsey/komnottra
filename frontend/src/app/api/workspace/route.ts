import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';

export async function GET() {
  try {
    const backendRes = await fetchBackend('/api/workspace', {
      method: 'GET',
    });

    const data = await backendRes.json();
    return NextResponse.json(data, { status: backendRes.status });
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
    return NextResponse.json(data, { status: backendRes.status });
  } catch (error: any) {
    console.error('BFF PATCH /workspace error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to update workspace settings.' },
      { status: 502 }
    );
  }
}
