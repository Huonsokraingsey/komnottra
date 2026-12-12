import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import c from './Camdx.module.css';

/** Riel, rounded: 63,000 ៛. */
export const riel = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : `${Math.round(n).toLocaleString('en-US')} ៛`;

/** 2026-11-20 → 20 Nov 2026 (date only, no time zone shift). */
export function day(iso: string | null | undefined): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** 2026-11 → Nov 2026. */
export function month(period: string): string {
  const [y, m] = period.split('-').map(Number);
  if (!y || !m) return period;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** A timestamp from the backend (UTC) → 12 Dec, 14:02 in the viewer's time. */
export function stamp(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Why a CamDX view couldn't load. A missing company TIN gets a link to Settings. */
export function Problem({ message }: { message: string }) {
  const needsTin = /TIN/.test(message) && /Settings/.test(message);
  return (
    <div className={c.problem} role="alert">
      <AlertTriangle size={18} aria-hidden style={{ color: 'var(--warning)', flex: 'none', marginTop: 2 }} />
      <div>
        {message}
        {needsTin && (
          <>
            {' '}
            <Link href="/settings">Open Settings</Link>
          </>
        )}
      </div>
    </div>
  );
}
