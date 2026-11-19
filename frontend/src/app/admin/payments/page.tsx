'use client';

import { AlertOctagon } from 'lucide-react';
import { useAdminPayments } from '@/hooks/useAdmin';
import {
  CustomerLink, LoadError, Loading, PaymentStatus, RefundButton, ResendEmailButton, ReviewItem, day, money, when,
} from '@/components/admin/parts';
import styles from '@/styles/admin.module.css';

export default function AdminPaymentsPage() {
  const { data, error, isPending } = useAdminPayments();
  if (isPending) return <Loading />;
  if (!data) return <LoadError error={error} />;

  return (
    <div className={styles.page}>
      <div>
        <h1 className={styles.title}>Payments</h1>
        <p className={styles.subtitle}>Newest first (latest 200), online and recorded by hand.</p>
      </div>

      {data.review.length > 0 && (
        <section className={`${styles.attention} ${styles.attentionRed}`} aria-labelledby="review-title">
          <h2 id="review-title" className={styles.attentionTitle}>
            <AlertOctagon size={16} aria-hidden /> Paid but not applied ({data.review.length})
          </h2>
          <p className={styles.attentionHint}>
            The money arrived, but the plan didn’t change. Sort it out with the customer (refund it, or they pay again
            correctly), then mark it handled with a note.
          </p>
          {data.review.map((c) => (
            <ReviewItem key={c.id} checkout={c} />
          ))}
        </section>
      )}

      <section className={styles.card} aria-label="All payments">
        {data.payments.length === 0 ? (
          <div className={styles.muted}>No payments yet.</div>
        ) : (
          <ul className={styles.list}>
            {data.payments.map((p) => (
              <li key={p.id} className={styles.payRow}>
                <div className={styles.payAmount}>
                  <b className={p.status === 'REFUNDED' ? styles.refunded : ''}>{money(p.amountCents)}</b>
                  <span className={styles.payKind}>{p.status === 'REFUNDED' ? 'Refunded' : p.online ? 'Online' : p.amountCents === 0 ? 'Gift' : 'By hand'}</span>
                </div>
                <div className={styles.listMain}>
                  {p.email ? (
                    <CustomerLink id={p.userId} name={p.name} email={p.email} />
                  ) : (
                    <span className={styles.muted}>Deleted account</span>
                  )}
                  <div className={styles.rowMeta}>
                    {p.planName} ({p.kind.toLowerCase()}) · {day(p.coversFrom)} – {day(p.coversTo)} · <code>{p.reference}</code> ·{' '}
                    {when(p.paidAt)}
                  </div>
                </div>
                <div className={styles.listSide}>
                  <PaymentStatus payment={p} />
                  <ResendEmailButton payment={p} />
                  <RefundButton payment={p} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
