'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Download, Loader2, X } from 'lucide-react';
import type { Checkout, PlanKey } from '@/types';
import { useCheckoutStatus, useSimulatePayment, useStartCheckout } from '@/hooks/useBilling';
import { formatPrice } from '@/lib/usePlanUsage';
import { CONTACT_EMAIL } from '@/lib/contact';
import { QrCode, qrCardPng } from '@/components/billing/QrCode';
import ds from '@/styles/dashboard.module.css';
import styles from '@/styles/billing.module.css';

const SHOW_DEV_TOOLS = process.env.NODE_ENV !== 'production';

function secondsLeft(expiresAt: string | null, now: number): number {
  if (!expiresAt) return Infinity;
  return Math.max(0, Math.floor((Date.parse(expiresAt) - now) / 1000));
}

function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * Paying on the same phone: save the QR, then open it from the bank app's "scan from photo".
 * Phones get the share sheet (Save Image, or straight to the bank app); others download it.
 */
function SaveQrButton({ checkout }: { checkout: Checkout }) {
  const [error, setError] = useState('');
  const save = async () => {
    setError('');
    try {
      const amount = formatPrice(checkout.amountCents);
      const blob = await qrCardPng(checkout.qrString!, amount, `Komnottra · ${checkout.planName}`);
      const name = `komnottra-khqr-${amount.replace(/[^0-9]/g, '')}.png`;
      const file = new File([blob], name, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: `KHQR ${amount}` });
          return;
        } catch (e) {
          if ((e as Error).name === 'AbortError') return; // closed the share sheet
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError((e as Error).message || 'Could not save the QR code.');
    }
  };
  return (
    <>
      <button type="button" className={ds.btnSecondary} onClick={save}>
        <Download size={14} aria-hidden /> Save QR image
      </button>
      <p className={styles.hint}>
        On this phone? Save the QR, then in your bank app choose scan from photo.
      </p>
      {error && (
        <p className={styles.hint} role="alert">
          {error}
        </p>
      )}
    </>
  );
}

function paidText(c: Checkout): string {
  if (c.kind === 'UPGRADE') return `You're on ${c.planName} now.`;
  if (c.kind === 'RENEWAL') return `Your next month on ${c.planName} is paid.`;
  return `Your ${c.planName} plan is active.`;
}

/** The KHQR for one payment, and what happened to it. Opens straight away for `plan`. */
export function PayModal({ plan, onClose }: { plan: PlanKey; onClose: () => void }) {
  const start = useStartCheckout();
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const status = useCheckoutStatus(checkout);
  const simulate = useSimulatePayment();
  const [now, setNow] = useState(() => Date.now());
  const started = useRef(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  const begin = () => {
    setCheckout(null);
    start.mutate(plan, { onSuccess: setCheckout });
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    begin();
    closeRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      clearInterval(tick);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const current = status.data ?? checkout;
  const left = secondsLeft(current?.expiresAt ?? null, now);
  const expired = current?.status === 'EXPIRED' || (current?.status === 'PENDING' && left === 0);

  let body;
  if (start.isPending || (!current && !start.error)) {
    body = (
      <div className={styles.loading}>
        <Loader2 size={28} className={styles.spin} aria-label="Getting your QR code" />
      </div>
    );
  } else if (start.error || !current) {
    body = (
      <>
        <div className={`${styles.stateIcon} ${styles.stateBad}`}>
          <AlertTriangle size={26} aria-hidden />
        </div>
        <p className={styles.what} role="alert">
          {start.error?.message || 'Could not start the payment.'}
        </p>
        <div className={styles.actions}>
          <button type="button" className={ds.btnPrimary} onClick={begin}>
            Try again
          </button>
        </div>
      </>
    );
  } else if (current.status === 'PAID') {
    body = (
      <>
        <div className={`${styles.stateIcon} ${styles.stateOk}`}>
          <Check size={28} aria-hidden />
        </div>
        <div className={styles.dialogTitle}>Payment received</div>
        <div className={styles.amount}>{formatPrice(current.amountCents)}</div>
        <p className={styles.what}>{paidText(current)} A receipt is on its way to your email.</p>
        {current.reference && <div className={styles.reference}>Reference {current.reference}</div>}
        <div className={styles.actions}>
          <button type="button" className={ds.btnPrimary} onClick={onClose}>
            Done
          </button>
        </div>
      </>
    );
  } else if (current.status === 'NEEDS_REVIEW' || current.status === 'RESOLVED') {
    body = (
      <>
        <div className={`${styles.stateIcon} ${styles.stateWarn}`}>
          <AlertTriangle size={26} aria-hidden />
        </div>
        <div className={styles.dialogTitle}>We received your payment</div>
        <p className={styles.what}>
          It couldn&apos;t be applied automatically, so we&apos;ll check it by hand and email you. Nothing is lost.
          Questions? Write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
        <div className={styles.actions}>
          <button type="button" className={ds.btnSecondary} onClick={onClose}>
            Close
          </button>
        </div>
      </>
    );
  } else if (expired || current.status === 'FAILED') {
    body = (
      <>
        <div className={`${styles.stateIcon} ${styles.stateWarn}`}>
          <AlertTriangle size={26} aria-hidden />
        </div>
        <div className={styles.dialogTitle}>
          {current.status === 'FAILED' ? "The payment didn't go through" : 'This QR code expired'}
        </div>
        <p className={styles.what}>Nothing was charged. Get a new QR code to try again.</p>
        <div className={styles.actions}>
          <button type="button" className={ds.btnPrimary} onClick={begin}>
            Get a new QR code
          </button>
        </div>
      </>
    );
  } else {
    body = (
      <>
        <div className={styles.dialogTitle}>Pay for {current.planName}</div>
        <div className={styles.amount}>{formatPrice(current.amountCents)}</div>
        {current.qrString && (
          <div className={styles.qrCard}>
            <div className={styles.qrCardHead}>KHQR</div>
            <QrCode value={current.qrString} label={`KHQR code to pay ${formatPrice(current.amountCents)}`} className={styles.qr} />
          </div>
        )}
        {current.providerStatus === 'scanned' ? (
          <div className={styles.scanned} role="status">
            Scanned. Confirm the payment in your bank app.
          </div>
        ) : (
          <p className={styles.hint}>Scan with ABA, ACLEDA, Wing or any bank app that supports KHQR.</p>
        )}
        {Number.isFinite(left) && (
          <div className={`${styles.timer} ${left <= 60 ? styles.timerLow : ''}`} aria-live="off">
            Expires in {clock(left)}
          </div>
        )}
        {current.qrString && <SaveQrButton checkout={current} />}
        <p className={styles.hint}>This page updates by itself once you&apos;ve paid.</p>
        {SHOW_DEV_TOOLS && (
          <div className={styles.devTools}>
            <button
              type="button"
              className={ds.btnSecondary}
              onClick={() => simulate.mutate({ id: current.id, outcome: 'pay' })}
              disabled={simulate.isPending}
            >
              Dev: paid
            </button>
            <button
              type="button"
              className={ds.btnSecondary}
              onClick={() => simulate.mutate({ id: current.id, outcome: 'expire' })}
              disabled={simulate.isPending}
            >
              Dev: expire
            </button>
          </div>
        )}
      </>
    );
  }

  return (
    <div className={styles.overlay} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-label="Pay for your plan">
        <button ref={closeRef} type="button" className={`${ds.btnGhost} ${styles.close}`} onClick={onClose} aria-label="Close">
          <X size={16} />
        </button>
        {body}
      </div>
    </div>
  );
}

export default PayModal;
