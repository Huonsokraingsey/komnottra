import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get('content-type') || '';

    let backendRes: Response;

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      backendRes = await fetchBackend('/api/scan', {
        method: 'POST',
        body: formData,
      });
    } else {
      const json = await req.json();
      backendRes = await fetchBackend('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(json),
      });
    }

    const data = await backendRes.json();

    if (!backendRes.ok) {
      return NextResponse.json(
        { success: false, error: data.detail || data.error || 'Scan failed' },
        { status: backendRes.status }
      );
    }

    return NextResponse.json(data);
  } catch (error: any) {
    console.error('BFF Scan error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Error communicating with OCR service' },
      { status: 502 }
    );
  }
}
