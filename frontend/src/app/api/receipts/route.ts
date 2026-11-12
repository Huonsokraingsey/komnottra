import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';

/** Passes the backend reply on; on errors, turns FastAPI's `detail` into `error` for the pages. */
function relay(data: any, status: number, fallback: string) {
  if (status >= 400) {
    const detail = typeof data?.detail === 'string' ? data.detail : '';
    return NextResponse.json({ success: false, error: detail || data?.error || fallback }, { status });
  }
  return NextResponse.json(data, { status });
}

export async function GET(req: NextRequest) {
  try {
    const { search } = new URL(req.url);
    const backendRes = await fetchBackend(`/api/receipts${search}`, {
      method: 'GET',
    });

    const data = await backendRes.json();
    return relay(data, backendRes.status, 'Failed to load receipts.');
  } catch (error: any) {
    console.error('BFF GET /receipts error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch receipts from core service.' },
      { status: 502 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const backendRes = await fetchBackend('/api/receipts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const data = await backendRes.json();
    return relay(data, backendRes.status, 'Failed to submit receipt.');
  } catch (error: any) {
    console.error('BFF POST /receipts error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to submit receipt to core service.' },
      { status: 502 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const backendRes = await fetchBackend('/api/receipts', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const data = await backendRes.json();
    return relay(data, backendRes.status, 'Failed to update receipt.');
  } catch (error: any) {
    console.error('BFF PATCH /receipts error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to update receipt.' },
      { status: 502 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { search } = new URL(req.url);
    const backendRes = await fetchBackend(`/api/receipts${search}`, {
      method: 'DELETE',
    });

    const data = await backendRes.json();
    return relay(data, backendRes.status, 'Failed to delete receipt.');
  } catch (error: any) {
    console.error('BFF DELETE /receipts error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to delete receipt.' },
      { status: 502 }
    );
  }
}
