import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';

export async function GET(req: NextRequest) {
  try {
    const { search } = new URL(req.url);
    const backendRes = await fetchBackend(`/api/export${search}`, {
      method: 'GET',
    });

    if (!backendRes.ok) {
      const data = await backendRes.json().catch(() => ({}));
      const detail = typeof data?.detail === 'string' ? data.detail : '';
      return NextResponse.json(
        { success: false, error: detail || 'Failed to generate Excel file' },
        { status: backendRes.status }
      );
    }

    const blob = await backendRes.blob();
    const contentDisposition =
      backendRes.headers.get('content-disposition') || 'attachment; filename="Komnottra_Export_2026.xlsx"';

    const headers = new Headers();
    headers.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    headers.set('Content-Disposition', contentDisposition);

    return new NextResponse(blob, {
      status: 200,
      headers,
    });
  } catch (error: any) {
    console.error('BFF Export error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to stream export from core service' },
      { status: 502 }
    );
  }
}
