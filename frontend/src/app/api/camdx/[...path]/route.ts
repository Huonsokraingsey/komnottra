import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import { isUuid } from '@/lib/appOrigin';

/**
 * The VAT refund page, passed through to the backend's /api/camdx/*. Only these shapes
 * are let through:
 *   GET  /api/camdx/vat?period=2026-11      VAT checks, VAT 200 boxes, the month's filing
 *   GET  /api/camdx/vat/<month>/pack        the refund pack (Excel)
 *   POST /api/camdx/vat/<month>/file        { choice }  carry forward or ask for a refund (simulated)
 *   POST /api/camdx/vat/<month>/withdraw
 *   POST /api/camdx/vat/lines/<receipt id>  { fixedAsset }
 *   POST /api/camdx/vat/basis               { basis }  exporter, QIP or neither
 *   GET  /api/camdx/vat/<month>/form        Form VAT 200 filled in: fields, layout, checks
 *   POST /api/camdx/vat/<month>/form        { fields }  the owner's changes before filing
 *   GET  /api/camdx/vat/<month>/form/pdf    the filled form (PDF)
 */
type Params = { params: Promise<{ path: string[] }> };

const notFound = () => NextResponse.json({ success: false, error: 'Not found.' }, { status: 404 });
const GETS = new Set(['vat']);
const MONTH = /^\d{4}-\d{2}$/;
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function postTarget(path: string[]): string | null {
  if (path.length === 2 && path[0] === 'vat' && path[1] === 'basis') return '/api/camdx/vat/basis';
  if (path.length === 3 && path[0] === 'vat' && MONTH.test(path[1]) && path[2] === 'form') {
    return `/api/camdx/vat/${path[1]}/form`;
  }
  if (path.length === 3 && path[0] === 'vat' && MONTH.test(path[1]) && (path[2] === 'file' || path[2] === 'withdraw')) {
    return `/api/camdx/vat/${path[1]}/${path[2]}`;
  }
  if (path.length === 3 && path[0] === 'vat' && path[1] === 'lines' && isUuid(path[2])) {
    return `/api/camdx/vat/lines/${path[2]}`;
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

/** The filled Form VAT 200: a PDF, not JSON. */
async function formPdf(period: string) {
  const res = await fetchBackend(`/api/camdx/vat/${period}/form/pdf`, { method: 'GET' });
  if (!res.ok) return pass(res, 'Could not build the form.');
  const headers = new Headers({ 'Content-Type': 'application/pdf', 'Cache-Control': 'no-store' });
  headers.set(
    'Content-Disposition',
    res.headers.get('content-disposition') || `attachment; filename="Form_VAT200_${period}.pdf"`
  );
  return new NextResponse(await res.blob(), { status: 200, headers });
}

/** The refund pack: a file, not JSON. */
async function pack(period: string) {
  const res = await fetchBackend(`/api/camdx/vat/${period}/pack`, { method: 'GET' });
  if (!res.ok) return pass(res, 'Could not build the refund pack.');
  const headers = new Headers({ 'Content-Type': XLSX });
  headers.set(
    'Content-Disposition',
    res.headers.get('content-disposition') || `attachment; filename="Komnottra_VAT_refund_pack_${period}.xlsx"`
  );
  return new NextResponse(await res.blob(), { status: 200, headers });
}

export async function GET(req: NextRequest, { params }: Params) {
  const path = (await params).path ?? [];
  if (path.length === 3 && path[0] === 'vat' && MONTH.test(path[1]) && path[2] === 'pack') {
    try {
      return await pack(path[1]);
    } catch (error) {
      return failed('GET /camdx/vat pack', error, 'Could not build the refund pack.');
    }
  }
  if (path.length === 4 && path[0] === 'vat' && MONTH.test(path[1]) && path[2] === 'form' && path[3] === 'pdf') {
    try {
      return await formPdf(path[1]);
    } catch (error) {
      return failed('GET /camdx/vat form pdf', error, 'Could not build the form.');
    }
  }
  if (path.length === 3 && path[0] === 'vat' && MONTH.test(path[1]) && path[2] === 'form') {
    try {
      return await pass(await fetchBackend(`/api/camdx/vat/${path[1]}/form`, { method: 'GET' }), 'Could not reach CamDX.');
    } catch (error) {
      return failed('GET /camdx/vat form', error, 'Could not reach CamDX.');
    }
  }
  if (path.length !== 1 || !GETS.has(path[0])) return notFound();
  const period = new URL(req.url).searchParams.get('period');
  const query = path[0] === 'vat' && period && MONTH.test(period) ? `?period=${period}` : '';
  try {
    return await pass(await fetchBackend(`/api/camdx/${path[0]}${query}`, { method: 'GET' }), 'Could not reach CamDX.');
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
