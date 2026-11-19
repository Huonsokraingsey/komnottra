'use client';

import Link from 'next/link';
import { AlertOctagon, CheckCircle2, Clock, MailWarning } from 'lucide-react';
import { useAdminOverview } from '@/hooks/useAdmin';
import {
  CustomerLink, EmailTag, LoadError, Loading, PlanTag, ResendEmailButton, ReviewItem, day, daysUntil, limit, money, when,
} from '@/components/admin/parts';
import type { PlanKey } from '@/types';
import styles from '@/styles/admin.module.css';

const PLAN_ORDER: { key: PlanKey; name: string }[] = [
  { key: 'FREE', name: 'Free' },
  { key: 'SMART', name: 'Smart' },
  { key: 'GROWTH', name: 'Growth' },
  { key: 'ENTERPRISE', name: 'Enterprise' },
];

export default function AdminOverviewPage() {
  const { data, error, isPending } = useAdminOverview();
  if (isPending) return <Loading />;
  if (!data) return <LoadError error={error} />;

  const { review, unsentEmails, endingSoon } = data.attention;
  const nothing = review.length + unsentEmails.length + endingSoon.length === 0;

  return (
    <div className={styles.page}>
      <div>
        <h1 className={styles.title}>Overview</h1>
        <p className={styles.subtitle}>{data.customers} accounts · {data.month.label}</p>
      </div>

      <section className={styles.statGrid} aria-label="Numbers">
        <div className={styles.stat}>
          <div className={styles.statLabel}>Accounts by plan</div>
          <div className={styles.planCounts}>
            {PLAN_ORDER.map(({ key, name }) => (
              <Link key={key} href={`/admin/customers?plan=${key}`} className={styles.planCount}>
                <span className={styles.planCountValue}>{data.plans[key] ?? 0}</span>
                <PlanTag plan={key} name={name} />
              </Link>
            ))}
          </div>
        </div>
        <div className={styles.stat}>
          <div className={styles.statLabel}>Received in {data.month.label}</div>
          <div className={styles.statValue}>{money(data.month.receivedCents)}</div>
          <div className={styles.statSub}>
            Online {money(data.month.onlineCents)} · by hand {money(data.month.manualCents)} · {data.month.payments}{' '}
            payment{data.month.payments === 1 ? '' : 's'}
          </div>
        </div>
        <div className={styles.stat}>
          <div className={styles.statLabel}>New sign-ups</div>
          <div className={styles.statValue}>{data.month.signUps}</div>
          <div className={styles.statSub}>this month</div>
        </div>
        <div className={styles.stat}>
          <div className={styles.statLabel}>Receipts scanned</div>
          <div className={styles.statValue}>{data.month.receiptsScanned.toLocaleString('en-US')}</div>
          <div className={styles.statSub}>this month, all customers</div>
        </div>
      </section>

      <section className={styles.card} aria-labelledby="attention-title">
        <h2 id="attention-title" className={styles.cardTitle}>Needs attention</h2>

        {nothing && (
          <div className={styles.allClear}>
            <CheckCircle2 size={18} aria-hidden /> Nothing needs attention.
          </div>
        )}

        {review.length > 0 && (
          <div className={`${styles.attention} ${styles.attentionRed}`}>
            <h3 className={styles.attentionTitle}>
              <AlertOctagon size={16} aria-hidden /> Paid but not applied ({review.length})
            </h3>
            <p className={styles.attentionHint}>
              The money arrived through CutLuy, but the plan didn’t change because the payment no longer fit the
              account. Contact the customer, refund or sort it out, then mark it handled.
            </p>
            {review.map((c) => (
              <ReviewItem key={c.id} checkout={c} />
            ))}
          </div>
        )}

        {unsentEmails.length > 0 && (
          <div className={`${styles.attention} ${styles.attentionOrange}`}>
            <h3 className={styles.attentionTitle}>
              <MailWarning size={16} aria-hidden /> Payment email not sent ({unsentEmails.length})
            </h3>
            <p className={styles.attentionHint}>
              The payment counts and the plan is applied; only the “Payment received” email (their receipt) didn’t
              go out. It’s retried automatically for 3 days.
            </p>
            {unsentEmails.map((p) => (
              <div key={p.id} className={styles.attentionRow}>
                <div className={styles.attentionRowMain}>
                  <CustomerLink id={p.userId} name={p.name} email={p.email} />
                  <div className={styles.rowMeta}>
                    {money(p.amountCents)} · {p.reference} · paid {when(p.paidAt)} <EmailTag status={p.emailStatus} />
                  </div>
                </div>
                <ResendEmailButton payment={p} />
              </div>
            ))}
          </div>
        )}

        {endingSoon.length > 0 && (
          <div className={`${styles.attention} ${styles.attentionYellow}`}>
            <h3 className={styles.attentionTitle}>
              <Clock size={16} aria-hidden /> Renewing within 7 days, not paid yet ({endingSoon.length})
            </h3>
            <p className={styles.attentionHint}>
              They’ve had the reminder email and banner. If they don’t pay by the date, they go to Free. Enterprise
              customers can’t pay online: send them an invoice.
            </p>
            {endingSoon.map((c) => {
              const left = c.renewsOn ? daysUntil(c.renewsOn, data.today) : 0;
              return (
                <div key={c.id} className={styles.attentionRow}>
                  <div className={styles.attentionRowMain}>
                    <CustomerLink id={c.id} name={c.name} email={c.email} />
                    <div className={styles.rowMeta}>
                      <PlanTag plan={c.plan} name={c.planName} /> renews {day(c.renewsOn, false)} (
                      {left <= 0 ? 'today' : left === 1 ? 'tomorrow' : `in ${left} days`}) · {c.receiptsUsed.toLocaleString('en-US')}/
                      {limit(c.receiptLimit)} receipts
                      {c.plan === 'ENTERPRISE' && <b> · pays by invoice</b>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
