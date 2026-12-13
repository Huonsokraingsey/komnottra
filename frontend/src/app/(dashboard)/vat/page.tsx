'use client';

import { Lock } from 'lucide-react';
import { useCurrentUser } from '@/hooks/useSession';
import styles from '@/styles/dashboard.module.css';
import { VatTab } from '@/components/camdx/VatTab';
import c from '@/components/camdx/Camdx.module.css';

/**
 * VAT refund: every purchase checked against GDT and MOC records through CamDX, the month's
 * Form VAT 200, and the refund claim. Owners only, since it's the company's own tax record.
 */
export default function VatPage() {
  const { currentUser } = useCurrentUser();
  const isOwner = currentUser?.role === 'OWNER';
  const canEdit = isOwner && !currentUser?.workspaceLocked;

  return (
    <div className={styles.queuePage}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>VAT refund</h1>
          <p className={styles.pageSubtitle}>
            Claim back the VAT you paid on purchases: check your receipts, see your result, then file.
          </p>
        </div>
      </div>

      {!isOwner ? (
        <div className={c.problem}>
          <Lock size={18} aria-hidden style={{ flex: 'none', marginTop: 2 }} />
          <div>This is the company&apos;s own tax record, so only workspace owners can open it.</div>
        </div>
      ) : (
        <VatTab canEdit={canEdit} />
      )}
    </div>
  );
}
