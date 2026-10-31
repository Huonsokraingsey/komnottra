import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    const backendRes = await fetchBackend('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const data = await backendRes.json();

    if (!backendRes.ok) {
      return NextResponse.json(
        { success: false, error: data.detail || data.error || 'Registration failed' },
        { status: backendRes.status }
      );
    }

    const response = NextResponse.json(data);

    const cookieHeader = backendRes.headers.get('set-cookie');
    if (cookieHeader) {
      response.headers.set('set-cookie', cookieHeader);
    }

    return response;
  } catch (error: any) {
    console.error('BFF Register error:', error);
    return NextResponse.json(
      { success: false, error: 'Could not connect to authentication service.' },
      { status: 502 }
    );
  }
}
