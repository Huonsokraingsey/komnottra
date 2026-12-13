'use client';

import React, { useState } from 'react';
import { AlertTriangle, CircleHelp, Info, Loader2, RefreshCw, ShieldAlert, ShieldCheck, ShieldX } from 'lucide-react';
import { useRecheckSupplier } from '@/hooks/useSupplierCheck';
import type { SupplierCheck, SupplierCheckNote, SupplierCheckStatus } from '@/types';
import css from './SupplierCheck.module.css';

/**
 * The supplier check through CamDX, as a small tag (lists) and as a panel (review screens).
 * Advice for whoever reviews the receipt: it never blocks saving or approving.
 */

const LABELS: Record<SupplierCheckStatus, string> = {
  verified: 'GDT verified',
  mismatch: 'Name mismatch',
  inactive: 'TIN inactive',
  not_found: 'TIN not found',
  unverified: 'Not verified',
};

const TONES: Record<SupplierCheckStatus, string> = {
  verified: css.ok,
  mismatch: css.warning,
  inactive: css.danger,
  not_found: css.danger,
  unverified: css.muted,
};

function StatusIcon({ status, size = 12 }: { status: SupplierCheckStatus; size?: number }) {
  if (status === 'verified') return <ShieldCheck size={size} aria-hidden="true" />;
  if (status === 'mismatch') return <ShieldAlert size={size} aria-hidden="true" />;
  if (status === 'unverified') return <CircleHelp size={size} aria-hidden="true" />;
  return <ShieldX size={size} aria-hidden="true" />;
}

/** Warnings other than the main result (e.g. a suspended tourism licence on a verified TIN). */
const extraWarnings = (check: SupplierCheck) =>
  check.notes.filter((n) => n.level === 'warning' && !n.code.startsWith('tin_')).length;

/** A compact tag for receipt lists. Nothing when the receipt was never checked. */
export function SupplierCheckTag({ check }: { check?: SupplierCheck | null }) {
  if (!check) return null;
  const warnings = extraWarnings(check);
  const tone = check.status === 'verified' && warnings > 0 ? css.warning : TONES[check.status];
  return (
    <span className={`${css.tag} ${tone}`} title={check.message}>
      <StatusIcon status={check.status} />
      {LABELS[check.status]}
      {warnings > 0 && (
        <>
          {' · '}
          <AlertTriangle size={11} aria-hidden="true" />
          {warnings} warning{warnings > 1 ? 's' : ''}
        </>
      )}
    </span>
  );
}

function NoteIcon({ level }: { level: SupplierCheckNote['level'] }) {
  if (level === 'ok') return <ShieldCheck size={14} className={css.noteIconOk} aria-hidden="true" />;
  if (level === 'warning') return <AlertTriangle size={14} className={css.noteIconWarning} aria-hidden="true" />;
  return <Info size={14} className={css.noteIconInfo} aria-hidden="true" />;
}

function checkedAtLabel(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/**
 * The full result: headline, each note with the agency it came from, and "Check again".
 * `receiptId` enables the button (the backend refuses it when CamDX is off).
 */
export function SupplierCheckPanel({ receiptId, check }: { receiptId?: string; check?: SupplierCheck | null }) {
  const recheck = useRecheckSupplier();
  // The latest answer from "Check again" wins over the (older) one the screen was opened
  // with, but only for the same receipt and while no newer result has come in.
  const [latest, setLatest] = useState<{ key: string; result: SupplierCheck } | null>(null);
  const key = `${receiptId ?? ''}|${check?.checkedAt ?? ''}`;
  const shown = (latest?.key === key ? latest.result : null) ?? check ?? null;

  if (!shown) return null;
  const notes = shown.notes.length ? shown.notes : [];
  const headlineInNotes = notes.some((n) => n.code.startsWith('tin_'));

  return (
    <section className={css.panel} aria-label="Supplier check through CamDX">
      <div className={css.panelHead}>
        <SupplierCheckTag check={shown} />
        <span className={css.via}>Supplier check via CamDX</span>
      </div>

      {!headlineInNotes && <p className={css.message}>{shown.message}</p>}

      {notes.length > 0 && (
        <ul className={css.notes}>
          {notes.map((n) => (
            <li key={n.code} className={css.note}>
              <NoteIcon level={n.level} />
              <span>
                {n.message} <span className={css.source}>{n.source}</span>
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className={css.panelFoot}>
        <span className={css.checkedAt}>
          {shown.checkedAt ? `Checked ${checkedAtLabel(shown.checkedAt)}` : ''}
          {shown.requestId ? ` · ref ${shown.requestId.slice(0, 8)}` : ''}
        </span>
        {receiptId && (
          <button
            type="button"
            className={css.recheck}
            disabled={recheck.isPending}
            onClick={() => recheck.mutate(receiptId, { onSuccess: (result) => setLatest({ key, result }) })}
          >
            {recheck.isPending ? <Loader2 size={12} className={css.spin} /> : <RefreshCw size={12} />}
            Check again
          </button>
        )}
      </div>
      {recheck.isError && <p className={css.error}>{recheck.error.message}</p>}
    </section>
  );
}
