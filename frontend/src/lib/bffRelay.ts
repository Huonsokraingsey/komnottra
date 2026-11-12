import { NextResponse } from 'next/server';

/**
 * Passes the backend reply on to the page. On errors, FastAPI puts the reason in
 * `detail` while pages read `error`, so it's moved across (with a fallback text).
 */
export function relay(data: any, status: number, fallback: string) {
  if (status >= 400) {
    const detail = typeof data?.detail === 'string' ? data.detail : '';
    return NextResponse.json({ success: false, error: detail || data?.error || fallback }, { status });
  }
  return NextResponse.json(data, { status });
}
