import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import { isUuid } from '@/lib/appOrigin';

/**
 * The CamDX data page, passed through to the backend's /api/camdx/*. Only these shapes
 * are let through:
 *   GET  /api/camdx/invoices                GDT e-invoices to and from your company
 *   POST /api/camdx/invoices/add            { ids }  add them to your books
 *   GET  /api/camdx/prices                  fair-price check
 *   GET  /api/camdx/passport                credit passport preview, grants and access log
 *   POST /api/camdx/grants                  a lender's grant
 *   POST /api/camdx/grants/<id>/revoke
 * The provider route a lender calls (/camdx/provider/...) is never proxied: it's only for
 * CamDX, not for browsers.
 */
type Params = { params: Promise<{ path: string[] }> };

const notFound = () => NextResponse.json({ success: false, error: 'Not found.' }, { status: 404 });
const GETS = new Set(['invoices', 'prices', 'passport']);

function postTarget(path: string[]): string | null {
  if (path.length === 2 && path[0] === 'invoices' && path[1] === 'add') return '/api/camdx/invoices/add';
  if (path.length === 1 && path[0] === 'grants') return '/api/camdx/grants';
  if (path.length === 3 && path[0] === 'grants' && isUuid(path[1]) && path[2] === 'revoke') {
    return `/api/camdx/grants/${path[1]}/revoke`;
  }
  return null;
}

async function pass(res: Response, fallback: string) {
  const data = await res.json().catch(() => ({}));
  if (res.ok) return NextResponse.json(data, { status: res.status });
  const detail = typeof data?.detail === 'string' ? data.detail : '';
  return NextResponse.json({ success: false, error: detail || data?.error || fallback }, { status: res.status });
}

function failed(where: string, error: unknown, message: string) {
  console.error(`BFF ${where} error:`, error);
  return NextResponse.json({ success: false, error: message }, { status: 502 });
}

export async function GET(_req: NextRequest, { params }: Params) {
  const path = (await params).path ?? [];
  if (path.length !== 1 || !GETS.has(path[0])) return notFound();
  try {
    return await pass(await fetchBackend(`/api/camdx/${path[0]}`, { method: 'GET' }), 'Could not reach CamDX.');
  } catch (error) {
    return failed(`GET /camdx/${path[0]}`, error, 'Could not reach CamDX.');
  }
}

export async function POST(req: NextRequest, { params }: Params) {
  const target = postTarget((await params).path ?? []);
  if (!target) return notFound();
  const json = await req.json().catch(() => ({}));
  try {
    const res = await fetchBackend(target, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(json ?? {}),
    });
    return await pass(res, 'That didn’t work. Please try again.');
  } catch (error) {
    return failed(`POST ${target}`, error, 'That didn’t work. Please try again.');
  }
}
