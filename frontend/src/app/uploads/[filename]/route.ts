import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';

export async function GET(
  req: NextRequest,
  context?: { params: Promise<{ filename: string }> | { filename: string } }
) {
  try {
    let filename = '';
    if (context?.params) {
      const resolved = await context.params;
      filename = resolved.filename;
    }
    if (!filename) {
      const parts = req.nextUrl.pathname.split('/');
      filename = parts[parts.length - 1];
    }

    const backendRes = await fetchBackend(`/uploads/${filename}`, {
      method: 'GET',
    });

    if (!backendRes.ok) {
      return new NextResponse('File Not Found', { status: 404 });
    }

    const blob = await backendRes.blob();
    const contentType = backendRes.headers.get('content-type') || 'image/jpeg';

    return new NextResponse(blob, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error: any) {
    console.error('BFF /uploads error:', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
