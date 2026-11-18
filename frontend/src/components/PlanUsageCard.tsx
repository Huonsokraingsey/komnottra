'use client';

import { useState, type ReactNode } from 'react';
import { CalendarClock, Gauge, Lock } from 'lucide-react';
import type { PlanBilling, PlanUsage, PlanWorkspace } from '@/types';
import { formatPrice, formatResetDate, useChooseActiveWorkspaces } from '@/lib/usePlanUsage';
import styles from '@/app/page.module.css';
import ds from '@/styles/dashboard.module.css';
import { CONTACT_EMAIL } from '@/lib/contact';
import { PlanPicker } from '@/components/billing/PlanPicker';
import { PaymentHistory } from '@/components/billing/PaymentHistory';
import billingStyles from '@/styles/billing.module.css';

/** `warn`: turn amber, then red, as it fills up (receipts). Off for counts where full is normal (workspaces). */
function Meter({ label, used, limit, warn = true }: { label: string; used: number; limit: number | null; warn?: boolean }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const level = limit === null || !warn ? '' : pct >= 100 ? styles.usageBarFull : pct >= 80 ? styles.usageBarWarn : '';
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

/** The plan owner's workspaces: receipts each used this billing period, and which are locked. */
function WorkspaceBreakdown({ workspaces }: { workspaces: PlanWorkspace[] }) {
  return (
    <ul className={styles.usageWorkspaceList}>
      {workspaces.map((w) => (
        <li key={w.id} className={styles.usageWorkspaceRow}>
          <span className={styles.usageWorkspaceName}>
            {w.locked && <Lock size={12} aria-label="Locked" />} {w.name}
          </span>
          <span className={styles.usageWorkspaceMeta}>
            {w.receiptsUsed} receipt{w.receiptsUsed === 1 ? '' : 's'}
            {w.locked ? ' · locked' : ''}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Shown when the plan covers fewer workspaces than the owner has: pick which stay active.
 * The others stay viewable and exportable. Allowed once per billing period.
 */
function ChooseActive({ usage, workspaces, limit }: { usage: PlanUsage; workspaces: PlanWorkspace[]; limit: number }) {
  const choose = useChooseActiveWorkspaces();
  const current = workspaces.filter((w) => !w.locked).map((w) => w.id);
  const [selected, setSelected] = useState<string[]>(current);
  const [saved, setSaved] = useState(false);

  const toggle = (id: string) => {
    setSaved(false);
    choose.reset();
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      // With a limit of 1, picking another simply moves the choice.
      return limit === 1 ? [id] : prev.length < limit ? [...prev, id] : prev;
    });
  };

  const unchanged = selected.length === current.length && selected.every((id) => current.includes(id));
  const noun = limit === 1 ? 'workspace' : 'workspaces';

  return (
    <div className={styles.usageChooseBox}>
      <div className={styles.usageMeterLabel}>
        Your {usage.planName} plan includes {limit} {noun}.{' '}
        {limit === 1 ? 'Choose which one stays active' : `Choose which ${limit} stay active`}
      </div>
      <p className={styles.usageNote}>
        The others are locked: everyone can still view and export their receipts, but nothing new can be added.
        {usage.canChooseActive
          ? ' You can change this once per billing period.'
          : ` You've already changed this billing period. You can change again on ${formatResetDate(usage.resetsOn)}.`}
      </p>
      <div className={styles.usageChooseList} role="group" aria-label="Active workspaces">
        {workspaces.map((w) => (
          <label key={w.id} className={styles.usageChooseOption}>
            <input
              type={limit === 1 ? 'radio' : 'checkbox'}
              name="active-workspace"
              checked={selected.includes(w.id)}
              onChange={() => toggle(w.id)}
              disabled={!usage.canChooseActive || choose.isPending}
            />
            <span>{w.name}</span>
          </label>
        ))}
      </div>
      {usage.canChooseActive && (
        <div className={styles.usageChooseActions}>
          <button
            type="button"
            className={ds.btnPrimary}
            onClick={() => choose.mutate(selected, { onSuccess: () => setSaved(true) })}
            disabled={unchanged || selected.length !== limit || choose.isPending}
          >
            {choose.isPending ? 'Saving…' : 'Keep these active'}
          </button>
          {selected.length !== limit && (
            <span className={styles.usageNote}>
              Choose {limit} {noun}.
            </span>
          )}
        </div>
      )}
      {choose.error && (
        <div className={styles.inviteNoticeError} role="alert">
          {choose.error.message}
        </div>
      )}
      {saved && <p className={styles.usageNote}>Saved.</p>}
    </div>
  );
}

/** The plan owner's billing: paid until when, and what happens on the next billing date. */
function BillingStatus({ billing }: { billing: PlanBilling }) {
  const renews = formatResetDate(billing.renewsOn);
  let text: ReactNode;
  if (billing.status === 'free') {
    text = billing.ended ? (
      <>
        Your <b>{billing.ended.planName}</b> plan ended on {formatResetDate(billing.ended.on)} because it wasn&apos;t
        renewed. Pay for a plan again and your workspaces unlock straight away.
      </>
    ) : (
      <>Free plan: nothing to pay. Receipts reset on {renews}.</>
    );
  } else if (billing.nextPlan) {
    text = (
      <>
        Paid until {formatResetDate(billing.paidUntil ?? billing.renewsOn)}. Your plan changes to{' '}
        <b>{billing.nextPlan.planName}</b> on {renews} (already paid).
      </>
    );
  } else if (billing.paidUntil && billing.paidUntil >= billing.renewsOn) {
    text = <>Paid until {formatResetDate(billing.paidUntil)}. The next period, from {renews}, is already paid.</>;
  } else {
    const price = billing.renewalPriceCents !== null ? ` for ${formatPrice(billing.renewalPriceCents)}` : '';
    text = (
      <>
        Paid until {formatResetDate(billing.paidUntil ?? billing.renewsOn)}. Renew <b>{billing.renewalPlanName}</b>
        {price} before {renews}, or your account moves to Free that day.
      </>
    );
  }
  return (
    <div className={styles.usageSchedule} role="status">
      <CalendarClock size={16} aria-hidden />
      <span>{text}</span>
    </div>
  );
}

/** The workspace owner's plan: receipts shared by their workspaces, workspaces, and this workspace's team. */
export function PlanUsageCard({ usage }: { usage: PlanUsage | null }) {
  const shared = !!usage && usage.workspacesUsed > 1;
  const overLimit =
    !!usage?.isPlanOwner &&
    usage.workspacesLimit !== null &&
    usage.workspacesUsed > usage.workspacesLimit &&
    !!usage.workspaces;
  const onlinePayment = !!usage?.isPlanOwner && !!usage.billing?.onlinePayment;

  return (
    <section className={ds.sectionCard} id="plan">
      <div className={ds.sectionHead}>
        <div className={ds.sectionHeadMain}>
          <div className={ds.sectionIcon}>
            <Gauge size={18} />
          </div>
          <div>
            <h2 className={ds.sectionTitle}>Plan &amp; usage</h2>
            <div className={ds.sectionDesc}>
              {usage
                ? `${usage.planName} plan${usage.isPlanOwner ? '' : " (the workspace owner's)"} · receipts reset on ${formatResetDate(usage.resetsOn)}`
                : 'Loading your plan…'}
            </div>
          </div>
        </div>
        {usage && <span className={ds.softBadge}>{usage.planName}</span>}
      </div>

      {usage && (
        <div className={styles.usageMeters}>
          {usage.isPlanOwner && usage.billing && <BillingStatus billing={usage.billing} />}

          <Meter
            label={
              !shared
                ? 'Receipts this period'
                : usage.isPlanOwner
                  ? 'Receipts this period (all workspaces)'
                  : 'Receipts this period (shared with the owner’s other workspaces)'
            }
            used={usage.receiptsUsed}
            limit={usage.receiptsLimit}
          />
          {usage.isPlanOwner && (
            <Meter label="Workspaces" used={usage.workspacesUsed} limit={usage.workspacesLimit} warn={false} />
          )}
          <Meter label="Team members in this workspace" used={usage.usersUsed} limit={usage.usersLimit} />

          {usage.isPlanOwner && usage.workspaces && usage.workspaces.length > 1 && (
            <WorkspaceBreakdown workspaces={usage.workspaces} />
          )}
          {overLimit && usage.workspaces && usage.workspacesLimit !== null && (
            <ChooseActive usage={usage} workspaces={usage.workspaces} limit={usage.workspacesLimit} />
          )}

          <p className={styles.usageNote}>
            {!usage.isPlanOwner ? (
              'This workspace uses its owner’s plan. Ask them if you need more.'
            ) : onlinePayment ? (
              <>Receipts are shared by all your workspaces. Team members include pending invites.</>
            ) : (
              <>
                To pay, renew or upgrade, contact <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
                Upgrading mid-period costs only the difference for the days left. Receipts are shared by all your
                workspaces. Team members include pending invites.
              </>
            )}
          </p>

          {onlinePayment && (
            <>
              <div className={billingStyles.section}>
                <h3 className={billingStyles.sectionTitle}>Pay, renew or change plan</h3>
                <p className={billingStyles.sectionNote}>
                  Pay by KHQR with any Cambodian bank app. Upgrading costs only the difference for the days left;
                  a cheaper plan starts from your next billing date.
                </p>
                <PlanPicker currentPlanName={usage.planName} />
              </div>
              <div className={billingStyles.section}>
                <h3 className={billingStyles.sectionTitle}>Payment history</h3>
                <PaymentHistory />
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}

export default PlanUsageCard;
