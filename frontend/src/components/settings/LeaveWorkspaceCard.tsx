'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { useLeaveWorkspace } from '@/hooks/useWorkspaces';
import styles from '@/styles/dashboard.module.css';

/**
 * Leaves the current workspace (everyone except its plan owner, who deletes it instead).
 * Receipts already submitted stay with the company. Getting back in needs a new invite.
 */
export function LeaveWorkspaceCard({ workspaceName }: { workspaceName: string }) {
  const router = useRouter();
  const leave = useLeaveWorkspace();
  const [confirming, setConfirming] = useState(false);

  return (
    <section className={`${styles.sectionCard} ${styles.dangerCard}`}>
      <div className={styles.sectionHead}>
        <div className={styles.sectionHeadMain}>
          <div className={`${styles.sectionIcon} ${styles.dangerIcon}`}>
            <LogOut size={18} />
          </div>
          <div>
            <h2 className={styles.sectionTitle}>Leave workspace</h2>
            <div className={styles.sectionDesc}>
              You&apos;ll lose access to {workspaceName}. Receipts you submitted stay with the company. To come back,
              an owner has to invite you again.
            </div>
          </div>
        </div>
      </div>

      {!confirming ? (
        <button type="button" className={styles.btnDanger} onClick={() => setConfirming(true)}>
          <LogOut size={14} /> Leave {workspaceName}
        </button>
      ) : (
        <div className={styles.dangerConfirm}>
          <div className={styles.dangerActions}>
            <button
              type="button"
              className={styles.btnSecondary}
              onClick={() => {
                setConfirming(false);
                leave.reset();
              }}
              disabled={leave.isPending}
            >
              Cancel
            </button>
            <button
              type="button"
              className={styles.btnDanger}
              onClick={() => leave.mutate(undefined, { onSuccess: () => router.push('/home') })}
              disabled={leave.isPending}
            >
              {leave.isPending ? 'Leaving…' : 'Yes, leave'}
            </button>
          </div>
          {leave.error && (
            <div className={styles.dangerError} role="alert">
              {leave.error.message}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default LeaveWorkspaceCard;
