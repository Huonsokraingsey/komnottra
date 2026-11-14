'use client';

import Link from 'next/link';
import { CalendarClock } from 'lucide-react';
import { formatPrice, formatResetDate, usePlanUsage } from '@/lib/usePlanUsage';
import styles from '@/styles/dashboard.module.css';

const SUPPORT_EMAIL = 'support@komnottra.org';

/**
 * For the plan owner only: the renewal is due within 7 days, or a paid plan ended unpaid.
 * Until online payment exists, they pay by contacting us.
 */
export function BillingBanner() {
  const { usage } = usePlanUsage();
  const billing = usage?.billing;
  if (!usage?.isPlanOwner || !billing) return null;

  if (billing.status === 'due_soon') {
    const price = billing.renewalPriceCents !== null ? ` (${formatPrice(billing.renewalPriceCents)})` : '';
    return (
      <div className={styles.lockedBanner} role="status">
        <CalendarClock size={16} aria-hidden />
        <span>
          Your <b>{billing.renewalPlanName}</b> plan renews on {formatResetDate(billing.renewsOn)}{price}. If it isn&apos;t
          paid by then, your account moves to Free that day. To pay, contact{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. <Link href="/settings#plan">See your plan</Link>
        </span>
      </div>
    );
  }

  if (billing.ended) {
    return (
      <div className={styles.lockedBanner} role="status">
        <CalendarClock size={16} aria-hidden />
        <span>
          Your <b>{billing.ended.planName}</b> plan ended on {formatResetDate(billing.ended.on)} because it wasn&apos;t
          renewed, so you&apos;re on Free now. Nothing was deleted. To pay and get it back, contact{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
        </span>
      </div>
    );
  }

  return null;
}

export default BillingBanner;
