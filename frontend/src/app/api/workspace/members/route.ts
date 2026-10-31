import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';

export async function GET() {
  try {
    const backendRes = await fetchBackend('/api/workspace/members', {
      method: 'GET',
    });

    const data = await backendRes.json();
    return NextResponse.json(data, { status: backendRes.status });
  } catch (error: any) {
    console.error('BFF GET /workspace/members error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch members.' },
      { status: 502 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const body = await req.json();
    const backendRes = await fetchBackend('/api/workspace/members', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const data = await backendRes.json();
    return NextResponse.json(data, { status: backendRes.status });
  } catch (error: any) {
    console.error('BFF DELETE /workspace/members error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to delete member.' },
      { status: 502 }
    );
  }
}
