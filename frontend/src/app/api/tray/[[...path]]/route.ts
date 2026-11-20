import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import { isUuid } from '@/lib/appOrigin';

/**
 * The Scan page's tray, passed through to the backend's /api/tray/*. Only these shapes
 * are let through (ids must be UUIDs):
 *   GET    /api/tray                      your unread photos, as stacks
 *   POST   /api/tray                      upload one photo (multipart, field "file")
 *   POST   /api/tray/combine              { stackIds }
 *   POST   /api/tray/stacks/<id>/order    { photoIds }
 *   POST   /api/tray/stacks/<id>/read     read a stack into a draft
 *   POST   /api/tray/photos/<id>/split
 *   DELETE /api/tray/photos/<id>
 */
type Params = { params: Promise<{ path?: string[] }> };

const notFound = () => NextResponse.json({ success: false, error: 'Not found.' }, { status: 404 });

function postTarget(path: string[]): string | null {
  if (path.length === 1 && path[0] === 'combine') return '/api/tray/combine';
  if (path.length === 3 && path[0] === 'stacks' && isUuid(path[1]) && ['order', 'read'].includes(path[2])) {
    return `/api/tray/stacks/${path[1]}/${path[2]}`;
  }
  if (path.length === 3 && path[0] === 'photos' && isUuid(path[1]) && path[2] === 'split') {
    return `/api/tray/photos/${path[1]}/split`;
  }
  return null;
}

/** Backend reply to the page. Errors carry `error`, plus what the Scan page needs to stop a batch. */
async function pass(res: Response, fallback: string) {
  const data = await res.json().catch(() => ({}));
  if (res.ok) return NextResponse.json(data, { status: res.status });
  const detail = typeof data?.detail === 'string' ? data.detail : '';
  return NextResponse.json(
    {
      success: false,
      error: detail || data?.error || fallback,
      // Plan limit reached, or a locked workspace: stop and show why.
      limitReached: ['PLAN_LIMIT', 'WORKSPACE_LOCKED'].includes(res.headers.get('x-komnottra-error') || ''),
      // Going too fast (HTTP 429): seconds until it works again.
      retryAfter: res.status === 429 ? data?.retry_after : undefined,
    },
    { status: res.status }
  );
}

function failed(where: string, error: unknown, message: string) {
  console.error(`BFF ${where} error:`, error);
  return NextResponse.json({ success: false, error: message }, { status: 502 });
}

export async function GET(_req: NextRequest, { params }: Params) {
  if ((await params).path?.length) return notFound();
  try {
    return await pass(await fetchBackend('/api/tray', { method: 'GET' }), 'Could not load your photos.');
  } catch (error) {
    return failed('GET /tray', error, 'Could not load your photos.');
  }
}

export async function POST(req: NextRequest, { params }: Params) {
  const path = (await params).path ?? [];

  if (path.length === 0) {
    // Upload: pass the one file on as it came.
    const form = await req.formData().catch(() => null);
    const file = form?.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ success: false, error: 'Choose a photo to upload.' }, { status: 400 });
    }
    const body = new FormData();
    body.append('file', file, file.name || 'receipt.jpg');
    try {
      return await pass(await fetchBackend('/api/tray', { method: 'POST', body }), 'Could not upload this photo.');
    } catch (error) {
      return failed('POST /tray', error, 'Could not upload this photo.');
    }
  }

  const target = postTarget(path);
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

export async function DELETE(_req: NextRequest, { params }: Params) {
  const path = (await params).path ?? [];
  if (path.length !== 2 || path[0] !== 'photos' || !isUuid(path[1])) return notFound();
  try {
    return await pass(await fetchBackend(`/api/tray/photos/${path[1]}`, { method: 'DELETE' }), 'Could not remove this photo.');
  } catch (error) {
    return failed('DELETE /tray', error, 'Could not remove this photo.');
  }
}
