import { NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';

export async function GET() {
  try {
    const backendRes = await fetchBackend('/api/auth/me', {
      method: 'GET',
    });

    if (!backendRes.ok) {
      return NextResponse.json({ success: true, user: null });
    }

    const data = await backendRes.json();
    return NextResponse.json(data);
  } catch (error: any) {
    console.error('BFF /me error:', error);
    return NextResponse.json({ success: true, user: null });
  }
}
