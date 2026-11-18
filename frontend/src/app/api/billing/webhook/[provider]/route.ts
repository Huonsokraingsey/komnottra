import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';

/**
 * The payment provider (CutLuy) telling us a payment changed. Public: the backend checks
 * the signature, so the body must reach it byte for byte, with the provider's headers.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  if (!/^[a-z]{1,20}$/.test(provider)) {
    return NextResponse.json({ success: false, error: 'Not found.' }, { status: 404 });
  }

  const raw = await req.text();
  const headers = new Headers({ 'Content-Type': req.headers.get('content-type') || 'application/json' });
  req.headers.forEach((value, name) => {
    if (name.startsWith('x-cutluy-') || name === 'x-fake-provider') headers.set(name, value);
  });

  try {
    const backendRes = await fetchBackend(`/api/billing/webhook/${provider}`, { method: 'POST', headers, body: raw });
    const data = await backendRes.json().catch(() => ({}));
    return NextResponse.json(data, { status: backendRes.status });
  } catch (error) {
    console.error('BFF POST /billing/webhook error:', error);
    // Not 2xx, so the provider tries again later.
    return NextResponse.json({ success: false, error: 'Try again.' }, { status: 502 });
  }
}
