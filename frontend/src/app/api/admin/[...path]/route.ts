import { NextRequest, NextResponse } from 'next/server';
import { fetchBackend } from '@/lib/bff-client';
import { relay } from '@/lib/bffRelay';

/**
 * The admin page's API, passed through to the backend's /api/admin/*. The backend decides
 * who gets in (ADMIN_EMAILS; everyone else gets 404), so this only keeps the path and
 * query to the shapes the admin page uses.
 */
const SEGMENT = /^[A-Za-z0-9-]{1,64}$/;
const SECTIONS = new Set(['overview', 'customers', 'payments', 'checkouts']);
const QUERY_KEYS = ['q', 'plan', 'status'];

const notFound = () => NextResponse.json({ success: false, error: 'Not found.' }, { status: 404 });

function backendPath(path: string[] | undefined): string | null {
  if (!path?.length || path.length > 4 || !SECTIONS.has(path[0]) || !path.every((s) => SEGMENT.test(s))) return null;
  return `/api/admin/${path.join('/')}`;
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const target = backendPath((await params).path);
  if (!target) return notFound();
  const query = new URLSearchParams();
  for (const key of QUERY_KEYS) {
    const value = req.nextUrl.searchParams.get(key);
    if (value) query.set(key, value.slice(0, 100));
  }
  try {
    const res = await fetchBackend(query.size ? `${target}?${query}` : target, { method: 'GET' });
    return relay(await res.json().catch(() => ({})), res.status, 'Could not load this.');
  } catch (error) {
    console.error('BFF GET /admin error:', error);
    return NextResponse.json({ success: false, error: 'Could not load this.' }, { status: 502 });
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const target = backendPath((await params).path);
  if (!target) return notFound();
  const body = await req.json().catch(() => ({}));
  try {
    const res = await fetchBackend(target, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    });
    return relay(await res.json().catch(() => ({})), res.status, 'That didn’t work. Please try again.');
  } catch (error) {
    console.error('BFF POST /admin error:', error);
    return NextResponse.json({ success: false, error: 'That didn’t work. Please try again.' }, { status: 502 });
  }
}
