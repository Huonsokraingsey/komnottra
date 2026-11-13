'use client';

import { Gauge } from 'lucide-react';
import type { PlanUsage } from '@/types';
import { formatResetDate } from '@/lib/usePlanUsage';
import styles from '@/app/page.module.css';
import ds from '@/styles/dashboard.module.css';

function Meter({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const level = limit === null ? '' : pct >= 100 ? styles.usageBarFull : pct >= 80 ? styles.usageBarWarn : '';
  return (
    <div className={styles.usageMeter}>
      <div className={styles.usageMeterRow}>
        <span className={styles.usageMeterLabel}>{label}</span>
        <span className={styles.usageMeterValue}>
          {limit === null ? `${used} · unlimited` : `${used} / ${limit}`}
        </span>
      </div>
      {limit !== null && (
        <div
          className={styles.usageBar}
          role="progressbar"
          aria-label={label}
          aria-valuenow={used}
          aria-valuemin={0}
          aria-valuemax={limit}
        >
          <div className={`${styles.usageBarFill} ${level}`} style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}

/** Plan name plus this month's receipts and team seats. */
export function PlanUsageCard({ usage }: { usage: PlanUsage | null }) {
  return (
    <section className={ds.sectionCard}>
      <div className={ds.sectionHead}>
        <div className={ds.sectionHeadMain}>
          <div className={ds.sectionIcon}>
            <Gauge size={18} />
          </div>
          <div>
            <h2 className={ds.sectionTitle}>Plan &amp; usage</h2>
            <div className={ds.sectionDesc}>
              {usage
                ? `${usage.planName} plan · receipts reset on ${formatResetDate(usage.resetsOn)}`
                : 'Loading your plan…'}
            </div>
          </div>
        </div>
        {usage && <span className={ds.softBadge}>{usage.planName}</span>}
      </div>

      {usage && (
        <div className={styles.usageMeters}>
          <Meter label="Receipts this month" used={usage.receiptsUsed} limit={usage.receiptsLimit} />
          <Meter label="Team members" used={usage.usersUsed} limit={usage.usersLimit} />
          <p className={styles.usageNote}>
            Need more? Contact <a href="mailto:support@komnottra.org">support@komnottra.org</a> to upgrade.
            Team members include pending invites.
          </p>
        </div>
      )}
    </section>
  );
}

export default PlanUsageCard;
