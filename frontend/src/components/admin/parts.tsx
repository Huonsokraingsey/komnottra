'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Mail, CheckCircle2 } from 'lucide-react';
import { useUI } from '@/context/UIContext';
import { useMarkCheckoutHandled, useResendPaymentEmail } from '@/hooks/useAdmin';
import type { AccountStatus, AdminCheckout, AdminPayment, PlanKey } from '@/types';
import ds from '@/styles/dashboard.module.css';
import styles from '@/styles/admin.module.css';

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

export function money(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return 'Custom';
  return `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-19" -> "19 Dec 2026" (no time zone involved). */
export function day(iso: string | null | undefined, withYear = true): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}${withYear ? ` ${y}` : ''}`;
}

/** A UTC time, shown in Phnom Penh time: "19 Nov 2026, 14:02". */
export function when(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-GB', {
    timeZone: 'Asia/Phnom_Penh',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Days from today (Phnom Penh) to a YYYY-MM-DD date. */
export function daysUntil(iso: string, today: string): number {
  return Math.round((Date.parse(iso) - Date.parse(today)) / 86_400_000);
}

export function limit(n: number | null): string {
  return n === null ? '∞' : n.toLocaleString('en-US');
}

/** "$20", "20.50", "1,250" -> cents. null when empty, NaN when not a valid amount. */
export function parseCents(text: string): number | null {
  const clean = text.replace(/[$,\s]/g, '');
  if (!clean) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return NaN;
  return Math.round(Number(clean) * 100);
}

// ---------------------------------------------------------------------------
// Tags
// ---------------------------------------------------------------------------

const STATUS: Record<AccountStatus, { label: string; className: string }> = {
  free: { label: 'Free', className: styles.tagMuted },
  ended: { label: 'Ended', className: styles.tagRed },
  active: { label: 'Active', className: styles.tagGreen },
  due_soon: { label: 'Due soon', className: styles.tagAmber },
};

/** Next to a plan tag: "free" would only repeat the plan, so it shows nothing. */
export function StatusTag({ status }: { status: AccountStatus }) {
  if (status === 'free') return null;
  const s = STATUS[status];
  return <span className={`${styles.tag} ${s.className}`}>{s.label}</span>;
}

export function PlanTag({ plan, name }: { plan: PlanKey; name: string }) {
  const cls = plan === 'FREE' ? styles.planFree : plan === 'SMART' ? styles.planSmart : plan === 'GROWTH' ? styles.planGrowth : styles.planEnterprise;
  return <span className={`${styles.planTag} ${cls}`}>{name}</span>;
}

export function EmailTag({ status }: { status: AdminPayment['emailStatus'] }) {
  if (status === 'none') return <span className={`${styles.tag} ${styles.tagMuted}`}>No email (gift)</span>;
  if (status === 'sent') return <span className={`${styles.tag} ${styles.tagGreen}`}>Emailed</span>;
  if (status === 'retrying') return <span className={`${styles.tag} ${styles.tagAmber}`}>Not sent yet, retrying</span>;
  return <span className={`${styles.tag} ${styles.tagRed}`}>Email failed</span>;
}

export function CustomerLink({ id, name, email }: { id: string; name: string | null; email: string | null }) {
  return (
    <Link href={`/admin/customers/${id}`} className={styles.customerLink}>
      <span className={styles.customerName}>{name || email || 'Deleted account'}</span>
      {email && <span className={styles.customerEmail}>{email}</span>}
    </Link>
  );
}

// ---------------------------------------------------------------------------
// Actions used on several pages
// ---------------------------------------------------------------------------

export function ResendEmailButton({ payment }: { payment: AdminPayment }) {
  const resend = useResendPaymentEmail();
  const { setSettingsNotice } = useUI();
  if (payment.emailStatus !== 'failed' && payment.emailStatus !== 'retrying') return null;
  return (
    <button
      type="button"
      className={`${ds.btnSecondary} ${ds.btnSmall}`}
      disabled={resend.isPending}
      onClick={() =>
        resend.mutate(payment.id, {
          onSuccess: () => setSettingsNotice(`Payment email sent to ${payment.email}.`),
          onError: (e) => setSettingsNotice(e.message, 'error'),
        })
      }
    >
      <Mail size={14} aria-hidden /> {resend.isPending ? 'Sending…' : 'Send email again'}
    </button>
  );
}

/** A NEEDS_REVIEW online payment: what went wrong, and "Mark handled" with a note saying what was done. */
export function ReviewItem({ checkout, showCustomer = true }: { checkout: AdminCheckout; showCustomer?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.reviewItem}>
      <div className={styles.reviewMain}>
        {showCustomer && <CustomerLink id={checkout.userId} name={checkout.name} email={checkout.email} />}
        <div className={styles.reviewWhat}>
          Paid <b>{money(checkout.amountCents)}</b> for {checkout.planName} ({checkout.kind.toLowerCase()}) ·{' '}
          {when(checkout.createdAt)}
        </div>
        {checkout.problem && <div className={styles.reviewProblem}>Why it wasn’t applied: {checkout.problem}</div>}
        {checkout.providerPaymentId && (
          <div className={styles.reviewRef}>CutLuy reference: <code>{checkout.providerPaymentId}</code></div>
        )}
      </div>
      {checkout.status === 'NEEDS_REVIEW' ? (
        <button type="button" className={`${ds.btnSecondary} ${ds.btnSmall}`} onClick={() => setOpen(true)}>
          <CheckCircle2 size={14} aria-hidden /> Mark handled…
        </button>
      ) : (
        <div className={styles.reviewHandled}>
          Handled by {checkout.handledBy} · {when(checkout.handledAt)}
          {checkout.handledNote && <div>“{checkout.handledNote}”</div>}
        </div>
      )}
      {open && <HandleDialog checkout={checkout} onClose={() => setOpen(false)} />}
    </div>
  );
}

function HandleDialog({ checkout, onClose }: { checkout: AdminCheckout; onClose: () => void }) {
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const handle = useMarkCheckoutHandled();
  const { setSettingsNotice } = useUI();
  const textRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    textRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (note.trim().length < 3) {
      setError('Write what you did, e.g. “refunded $20 via ABA on 19 Nov”.');
      return;
    }
    handle.mutate(
      { id: checkout.id, note: note.trim() },
      {
        onSuccess: () => {
          setSettingsNotice('Marked as handled.');
          onClose();
        },
        onError: (err) => setError(err.message),
      }
    );
  };

  return (
    <div className={ds.confirmOverlay} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form className={ds.confirmBox} role="dialog" aria-modal="true" aria-labelledby="handle-title" onSubmit={submit}>
        <h2 id="handle-title" className={ds.confirmTitle}>Mark this payment as handled?</h2>
        <div className={ds.confirmMessage}>
          {checkout.name || checkout.email} paid {money(checkout.amountCents)}. Nothing changes on their plan: sort it
          out with them first (refund it, or they pay again correctly), then write what you did.
        </div>
        <label className={ds.formLabel} htmlFor="handle-note">What did you do?</label>
        <textarea
          id="handle-note"
          ref={textRef}
          className={`${ds.formInput} ${styles.noteInput}`}
          rows={3}
          maxLength={500}
          placeholder="e.g. Refunded $20 via ABA on 19 Nov"
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setError('');
          }}
        />
        {error && <div className={ds.fieldError} role="alert">{error}</div>}
        <div className={ds.confirmActions}>
          <button type="button" className={ds.btnSecondary} onClick={onClose}>Cancel</button>
          <button type="submit" className={ds.btnPrimary} disabled={handle.isPending}>
            {handle.isPending ? 'Saving…' : 'Mark handled'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function LoadError({ error }: { error: Error | null }) {
  return (
    <div className={styles.loadError} role="alert">
      {error?.message || 'Could not load this.'}
    </div>
  );
}

export function Loading() {
  return <div className={styles.loading}>Loading…</div>;
}
