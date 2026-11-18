'use client';

import { useState } from 'react';
import { Mail } from 'lucide-react';
import type { PaymentOption, PlanKey } from '@/types';
import { usePaymentOptions } from '@/hooks/useBilling';
import { formatPrice, formatResetDate } from '@/lib/usePlanUsage';
import { CONTACT_EMAIL } from '@/lib/contact';
import { PayModal } from '@/components/billing/PayModal';
import ds from '@/styles/dashboard.module.css';
import styles from '@/styles/billing.module.css';

/** The button text and the line under it, for what paying for this plan today means. */
function describe(o: PaymentOption, currentName: string): { label: string; detail: string } | null {
  if (o.kind === null || o.amountCents === null || !o.coversFrom || !o.coversTo) return null;
  const price = formatPrice(o.amountCents);
  const from = formatResetDate(o.coversFrom);
  const to = formatResetDate(o.coversTo);
  if (o.kind === 'NEW') return { label: `Choose ${o.planName} · ${price}`, detail: `Starts today, until ${to}.` };
  if (o.kind === 'UPGRADE')
    return { label: `Upgrade · ${price} now`, detail: `The difference for the days left, until ${to}. Starts straight away.` };
  if (o.current) return { label: `Renew · ${price}`, detail: `Your next month: ${from} to ${to}.` };
  return { label: `Switch · ${price}`, detail: `From ${from}. You keep ${currentName} until then.` };
}

/** Every paid plan with the right action and price for this account today. Plan owners only. */
export function PlanPicker({ currentPlanName }: { currentPlanName: string }) {
  const { data, error, isPending } = usePaymentOptions();
  const [paying, setPaying] = useState<PlanKey | null>(null);

  if (isPending) return <p className={styles.empty}>Loading plans…</p>;
  if (error || !data) return <p className={styles.empty}>Couldn&apos;t load the plans. {error?.message}</p>;

  return (
    <>
      <div className={styles.options}>
        {data.options.map((o) => {
          const action = describe(o, currentPlanName);
          return (
            <div key={o.plan} className={`${styles.option} ${o.current ? styles.optionCurrent : ''}`}>
              <div className={styles.optionHead}>
                <span className={styles.optionName}>{o.planName}</span>
                {o.current && <span className={styles.optionBadge}>Your plan</span>}
              </div>
              <div className={styles.optionPrice}>
                {o.priceCents !== null ? `${formatPrice(o.priceCents)} / month` : 'Custom price'}
              </div>
              <div className={styles.optionDetail}>
                {action
                  ? action.detail
                  : o.priceCents === null
                    ? 'More receipts, workspaces and a price that fits your organisation.'
                    : o.unavailable}
              </div>
              {!action && o.priceCents === null && (
                <a
                  className={`${ds.btnSecondary} ${styles.optionButton}`}
                  href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`${o.planName} plan`)}`}
                >
                  <Mail size={14} aria-hidden /> Contact us
                </a>
              )}
              {action && (
                <button
                  type="button"
                  className={`${o.current || o.kind === 'UPGRADE' ? ds.btnPrimary : ds.btnSecondary} ${styles.optionButton}`}
                  onClick={() => setPaying(o.plan)}
                >
                  {action.label}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {paying && <PayModal plan={paying} onClose={() => setPaying(null)} />}
    </>
  );
}

export default PlanPicker;
