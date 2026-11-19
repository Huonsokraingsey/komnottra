'use client';

import { usePaymentHistory } from '@/hooks/useBilling';
import { formatPrice, formatResetDate } from '@/lib/usePlanUsage';
import styles from '@/styles/billing.module.css';

const KIND = { NEW: 'New plan', UPGRADE: 'Upgrade', RENEWAL: 'Renewal' } as const;

function paidOn(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Phnom_Penh' });
}

/** The plan owner's payments, newest first. */
export function PaymentHistory() {
  const { data, error, isPending } = usePaymentHistory();
  if (isPending) return <p className={styles.empty}>Loading payments…</p>;
  if (error || !data) return <p className={styles.empty}>Couldn&apos;t load your payments.</p>;
  if (data.length === 0) return <p className={styles.empty}>No payments yet.</p>;

  return (
    <ul className={styles.history}>
      {data.map((p) => (
        <li key={p.id} className={styles.historyRow}>
          <span className={styles.historyWhat}>
            {p.planName} · {KIND[p.kind]}
          </span>
          <span className={styles.historyAmount}>
            {p.refunded ? <s>{formatPrice(p.amountCents)}</s> : formatPrice(p.amountCents)}
          </span>
          <span className={styles.historyMeta}>
            {paidOn(p.paidAt)} · covers {formatResetDate(p.coversFrom)} – {formatResetDate(p.coversTo)} · {p.reference}
            {p.refunded && ' · Refunded'}
          </span>
        </li>
      ))}
    </ul>
  );
}

export default PaymentHistory;
