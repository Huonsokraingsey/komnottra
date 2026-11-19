'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Mail, CheckCircle2, Undo2 } from 'lucide-react';
import { useUI } from '@/context/UIContext';
import { useMarkCheckoutHandled, useMarkRefunded, useResendPaymentEmail } from '@/hooks/useAdmin';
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
  const handle = useMarkCheckoutHandled();
  const { setSettingsNotice } = useUI();
  return (
    <NoteDialog
      title="Mark this payment as handled?"
      message={
        <>
          {checkout.name || checkout.email} paid {money(checkout.amountCents)}. Nothing changes on their plan: sort it
          out with them first (refund it, or they pay again correctly), then write what you did.
        </>
      }
      label="What did you do?"
      placeholder="e.g. Refunded $20 via ABA on 19 Nov"
      emptyError="Write what you did, e.g. “refunded $20 via ABA on 19 Nov”."
      submitLabel="Mark handled"
      run={async (note) => {
        await handle.mutateAsync({ id: checkout.id, note });
        setSettingsNotice('Marked as handled.');
      }}
      onClose={onClose}
    />
  );
}

/** Paid, then the money was sent back outside the app: mark it, with how it was refunded. */
export function RefundButton({ payment }: { payment: AdminPayment }) {
  const [open, setOpen] = useState(false);
  const refund = useMarkRefunded();
  const { setSettingsNotice } = useUI();
  if (payment.status !== 'PAID' || payment.amountCents <= 0) return null;
  return (
    <>
      <button type="button" className={`${ds.btnSecondary} ${ds.btnSmall}`} onClick={() => setOpen(true)}>
        <Undo2 size={14} aria-hidden /> Mark as refunded…
      </button>
      {open && (
        <NoteDialog
          title={`Mark ${money(payment.amountCents)} (${payment.reference}) as refunded?`}
          message={
            <>
              Only once you’ve sent the money back (CutLuy or bank): this doesn’t send anything. The payment stays in
              the history, marked refunded, and stops counting as money received. Their plan stays as it is; end it
              separately if they should lose it too.
            </>
          }
          label="How was it refunded?"
          placeholder="e.g. Sent back via ABA, ref 8812"
          emptyError="Write how it was refunded, e.g. “sent back via ABA, ref 8812”."
          submitLabel="Mark refunded"
          run={async (note) => {
            await refund.mutateAsync({ id: payment.id, note });
            setSettingsNotice(`${payment.reference} marked as refunded.`);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

/** "Emailed", "Email failed"… or "Refunded" with how. */
export function PaymentStatus({ payment }: { payment: AdminPayment }) {
  if (payment.status === 'REFUNDED') {
    return (
      <span className={`${styles.tag} ${styles.tagMuted}`} title={payment.refundNote ?? undefined}>
        Refunded {when(payment.refundedAt).split(',')[0]}
      </span>
    );
  }
  return <EmailTag status={payment.emailStatus} />;
}

/** A dialog asking for a short note before doing something (the note is kept in the log). */
function NoteDialog({
  title, message, label, placeholder, emptyError, submitLabel, run, onClose,
}: {
  title: string;
  message: React.ReactNode;
  label: string;
  placeholder: string;
  emptyError: string;
  submitLabel: string;
  run: (note: string) => Promise<void>;
  onClose: () => void;
}) {
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    textRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (note.trim().length < 3) return setError(emptyError);
    setBusy(true);
    try {
      await run(note.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That didn’t work. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={ds.confirmOverlay} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form className={ds.confirmBox} role="dialog" aria-modal="true" aria-labelledby="note-title" onSubmit={submit}>
        <h2 id="note-title" className={ds.confirmTitle}>{title}</h2>
        <div className={ds.confirmMessage}>{message}</div>
        <label className={ds.formLabel} htmlFor="note-text">{label}</label>
        <textarea
          id="note-text"
          ref={textRef}
          className={`${ds.formInput} ${styles.noteInput}`}
          rows={3}
          maxLength={300}
          placeholder={placeholder}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setError('');
          }}
        />
        {error && <div className={ds.fieldError} role="alert">{error}</div>}
        <div className={ds.confirmActions}>
          <button type="button" className={ds.btnSecondary} onClick={onClose}>Cancel</button>
          <button type="submit" className={ds.btnPrimary} disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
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
