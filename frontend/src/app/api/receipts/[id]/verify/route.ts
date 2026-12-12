import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import { relay } from '@/lib/bffRelay';
import { isUuid } from '@/lib/appOrigin';

/** Checks a receipt's supplier again through CamDX (TIN, shop name, licences). */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json({ success: false, error: 'Receipt not found.' }, { status: 404 });
  }
  try {
    const backendRes = await fetchBackend(`/api/receipts/${id}/verify`, { method: 'POST' });
    const data = await backendRes.json().catch(() => ({}));
    return relay(data, backendRes.status, 'The supplier could not be checked right now.');
  } catch (error) {
    console.error('BFF POST /receipts/[id]/verify error:', error);
    return NextResponse.json({ success: false, error: 'The supplier could not be checked right now.' }, { status: 502 });
  }
}
