'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CalendarClock } from 'lucide-react';
import type { PlanKey } from '@/types';
import { formatPrice, formatResetDate, usePlanUsage } from '@/lib/usePlanUsage';
import { PayModal } from '@/components/billing/PayModal';
import styles from '@/styles/dashboard.module.css';
import { CONTACT_EMAIL } from '@/lib/contact';

/**
 * For the plan owner only: the renewal is due within 7 days, or a paid plan ended unpaid.
 * With online payment they pay right here by KHQR; otherwise they contact us.
 */
export function BillingBanner() {
  const { usage } = usePlanUsage();
  const [paying, setPaying] = useState<PlanKey | null>(null);
  const billing = usage?.billing;
  if (!usage?.isPlanOwner || !billing) return null;

  const contact = (
    <>
      To pay, contact <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
    </>
  );
  const payButton = (plan: PlanKey, label: string) => (
    <button type="button" className={styles.bannerButton} onClick={() => setPaying(plan)}>
      {label}
    </button>
  );
  // Outside the banner: once paid, the banner goes away but the "Payment received" pop-up stays.
  const modal = paying && <PayModal plan={paying} onClose={() => setPaying(null)} />;

  let banner = null;
  if (billing.status === 'due_soon') {
    const price = billing.renewalPriceCents !== null ? ` (${formatPrice(billing.renewalPriceCents)})` : '';
    const canPay = billing.onlinePayment && billing.renewalPriceCents !== null;
    banner = (
      <div className={styles.lockedBanner} role="status">
        <CalendarClock size={16} aria-hidden />
        <span>
          Your <b>{billing.renewalPlanName}</b> plan renews on {formatResetDate(billing.renewsOn)}{price}. If it isn&apos;t
          paid by then, your account moves to Free that day. {canPay ? null : contact}{' '}
          <Link href="/settings#plan">See your plan</Link>
        </span>
        {canPay && payButton(billing.renewalPlan, 'Pay now')}
      </div>
    );
  } else if (billing.ended) {
    banner = (
      <div className={styles.lockedBanner} role="status">
        <CalendarClock size={16} aria-hidden />
        <span>
          Your <b>{billing.ended.planName}</b> plan ended on {formatResetDate(billing.ended.on)} because it wasn&apos;t
          renewed, so you&apos;re on Free now. Nothing was deleted.{' '}
          {billing.onlinePayment ? 'Pay again and everything unlocks straight away.' : <>To pay and get it back, contact{' '}
            <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</>}
        </span>
        {billing.onlinePayment && billing.ended.plan !== 'ENTERPRISE' && payButton(billing.ended.plan, `Get ${billing.ended.planName} back`)}
      </div>
    );
  }

  return (
    <>
      {banner}
      {modal}
    </>
  );
}

export default BillingBanner;
