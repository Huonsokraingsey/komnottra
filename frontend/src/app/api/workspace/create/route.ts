import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const backendRes = await fetchBackend('/api/workspace/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const data = await backendRes.json();
    const response = NextResponse.json(data, { status: backendRes.status });

    const cookieHeader = backendRes.headers.get('set-cookie');
    if (cookieHeader) {
      response.headers.set('set-cookie', cookieHeader);
    }

    return response;
  } catch (error: any) {
    console.error('BFF POST /workspace/create error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to create workspace.' },
      { status: 502 }
    );
  }
}
