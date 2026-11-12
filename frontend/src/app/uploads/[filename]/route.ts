import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';

// Receipt photos are named receipt-<32 hex>.<ext>; anything else is refused before reaching the backend.
const PHOTO_NAME = /^receipt-[0-9a-f]{32}\.(jpg|jpeg|png|webp|pdf)$/;

/**
 * Receipt photo, passed through from the backend with the user's session.
 * The backend only serves photos from the signed-in user's own workspace.
 */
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

    if (!PHOTO_NAME.test(filename)) {
      return new NextResponse('File Not Found', { status: 404 });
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
        // Private: only this user's browser may cache it, never Cloudflare or other shared caches.
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error: any) {
    console.error('BFF /uploads error:', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
