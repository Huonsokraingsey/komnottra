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
      const detail = typeof data.detail === 'string' ? data.detail : '';
      return NextResponse.json(
        {
          success: false,
          error: detail || data.error || 'Scan failed',
          // Lets the scan screens stop a batch and show the reason (plan limit, or a locked workspace).
          limitReached: ['PLAN_LIMIT', 'WORKSPACE_LOCKED'].includes(backendRes.headers.get('x-komnottra-error') || ''),
          // Set when scanning too fast (HTTP 429): seconds until scanning works again.
          retryAfter: backendRes.status === 429 ? data.retry_after : undefined,
        },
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
