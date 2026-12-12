'use client';

import React, { useState } from 'react';
import { useConfirm } from '@/context/ConfirmContext';
import Link from 'next/link';
import { CheckSquare, CheckCircle, Check, X, Eye, Camera, Loader2, CheckCheck } from 'lucide-react';
import { formatDisplayDate } from '@/lib/dateUtils';
import { useUI } from '@/context/UIContext';
import { useReceiptList } from '@/hooks/useReceipts';
import { useCurrentUser } from '@/hooks/useSession';
import { useWorkspaceInfo } from '@/hooks/useWorkspaceSettings';
import { useBatchDecision, useReceiptDecision } from '@/hooks/useReceiptActions';
import styles from '@/styles/dashboard.module.css';
import { ShopName } from '@/components/ShopName';
import { SupplierCheckTag } from '@/components/SupplierCheck';

export default function ApprovalsPage() {
  const { currentUser } = useCurrentUser();
  const { exchangeRate } = useWorkspaceInfo();
  const receipts = useReceiptList();
  const { handleOpenEditReceipt, setSettingsNotice } = useUI();

  // Approve / reject (owners only; the backend enforces it and its reason is shown).
  const decision = useReceiptDecision();
  const batch = useBatchDecision();
  const isBatchApproving = batch.isPending;
  const confirm = useConfirm();

  const handleQueueDecision = (id: string, action: 'approve' | 'reject') => {
    decision.mutate(
      { id, action },
      {
        onSuccess: () =>
          setSettingsNotice(action === 'approve' ? 'Receipt approved and added to reports!' : 'Receipt claim rejected.'),
        onError: (err) => setSettingsNotice(err.message, 'error'),
      }
    );
  };

  const handleApproveAllQueue = async () => {
    const ids = receipts.filter((r) => r.status === 'PENDING').map((r) => r.id);
    if (ids.length === 0) return;
    const n = ids.length;
    const ok = await confirm({
      title: `Approve all ${n} receipt${n > 1 ? 's' : ''}?`,
      message: 'They go straight into the monthly reports and exports.',
      confirmLabel: `Approve ${n}`,
      tone: 'success',
    });
    if (!ok) return;
    batch.mutate(
      { ids, action: 'approve' },
      {
        onSuccess: () => setSettingsNotice(`Approved ${n} claim${n > 1 ? 's' : ''}. They are now in Reports.`),
        onError: (err) => setSettingsNotice(err.message, 'error'),
      }
    );
  };

  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('PENDING');
  // Owner actions (approve, edit, change settings) are off in a locked workspace: view and export only.
  const isOwner = currentUser?.role === 'OWNER' && !currentUser?.workspaceLocked;

  const pendingReceipts = receipts.filter((r) => r.status === 'PENDING');
  const approvedReceipts = receipts.filter((r) => r.status === 'APPROVED');
  const rejectedReceipts = receipts.filter((r) => r.status === 'REJECTED');

  const filteredReceipts = receipts.filter((r) => {
    if (filter === 'ALL') return true;
    if (filter === 'PENDING') return r.status === 'PENDING';
    if (filter === 'APPROVED') return r.status === 'APPROVED';
    if (filter === 'REJECTED') return r.status === 'REJECTED';
    return true;
  });

  const statusLabel = (status: string) => status.charAt(0) + status.slice(1).toLowerCase();

  return (
    <div className={styles.queuePage}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Approvals</h1>
          <p className={styles.pageSubtitle}>
            {isOwner
              ? 'Approve team receipts before they go into the tax books.'
              : 'Receipts waiting for the workspace owner to approve.'}
          </p>
        </div>

        <div className={styles.headerControls}>
          {isOwner && pendingReceipts.length > 1 && (
            <button type="button" className={styles.btnSuccess} onClick={handleApproveAllQueue} disabled={isBatchApproving}>
              {isBatchApproving ? <Loader2 size={14} className={styles.spin} /> : <CheckCheck size={14} />}
              Approve all ({pendingReceipts.length})
            </button>
          )}
        </div>
      </div>

      <div className={`${styles.segmented} ${styles.queueTabs}`} role="tablist">
        {(
          [
            { id: 'PENDING', label: 'Pending', count: pendingReceipts.length },
            { id: 'APPROVED', label: 'Approved', count: approvedReceipts.length },
            { id: 'REJECTED', label: 'Rejected', count: rejectedReceipts.length },
            { id: 'ALL', label: 'All', count: receipts.length },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={filter === tab.id}
            className={`${styles.segmentBtn} ${filter === tab.id ? styles.segmentOn : ''}`}
            onClick={() => setFilter(tab.id)}
          >
            {tab.label} ({tab.count})
          </button>
        ))}
      </div>

      {receipts.length === 0 ? (
        <div className={`${styles.sectionCard} ${styles.emptyState}`}>
          <div className={styles.emptyStateIcon}>
            <CheckSquare size={24} />
          </div>
          <div className={styles.emptyStateTitle}>Nothing to approve yet</div>
          <div className={styles.emptyStateText}>Scan or upload receipts and they will show up here.</div>
          <Link href="/scan" className={styles.btnPrimary} style={{ marginTop: '16px' }}>
            <Camera size={15} /> Scan a receipt
          </Link>
        </div>
      ) : filteredReceipts.length === 0 ? (
        <div className={`${styles.sectionCard} ${styles.emptyState}`}>
          <div className={styles.emptyStateIcon}>
            <CheckCircle size={24} />
          </div>
          <div className={styles.emptyStateTitle}>No receipts in this tab</div>
          <div className={styles.emptyStateText}>Everything here has been handled.</div>
        </div>
      ) : (
        <div className={styles.queueList}>
          {filteredReceipts.map((r) => {
            const isPending = r.status === 'PENDING';
            const isApproved = r.status === 'APPROVED';
            const isIncome = r.type === 'INCOME';
            const totalNum = Math.abs(r.total || 0);
            const isUsd = r.currency === 'USD';
            const formattedTotal = isUsd
              ? `${isIncome ? '+' : '−'}$${totalNum.toFixed(2)}`
              : `${isIncome ? '+' : '−'}${Math.round(totalNum).toLocaleString()} ៛`;
            const converted = isUsd
              ? `≈ ${Math.round(totalNum * exchangeRate).toLocaleString()} ៛`
              : `≈ $${(totalNum / exchangeRate).toFixed(2)}`;
            const statusClass = isPending ? styles.tagPending : isApproved ? styles.tagApproved : styles.tagRejected;

            return (
              <div key={r.id} className={styles.queueRow}>
                <div className={styles.queueMain}>
                  <div className={styles.queueName}>
                    <ShopName name={r.payee} /> <SupplierCheckTag check={r.supplierCheck} />
                  </div>
                  <div className={styles.queueMeta}>
                    <span className={isIncome ? styles.metaIncome : styles.metaExpense}>
                      {isIncome ? 'Income' : 'Expense'}
                    </span>
                    {' · '}
                    {formatDisplayDate(r.date)}
                    {r.receiptNo ? ` · #${r.receiptNo}` : ''} · {r.expenseCode || 'General'}
                    {r.claimant?.email && <span className={styles.queueClaimant}>{r.claimant.email}</span>}
                  </div>
                </div>

                <div className={styles.queueAmountBlock}>
                  <div className={styles.queueAmount}>
                    <div className={isIncome ? styles.batchCardAmountIncome : styles.batchCardAmountExpense}>
                      {formattedTotal}
                    </div>
                    <div className={styles.queueConverted}>{converted}</div>
                  </div>
                  <span className={`${styles.tag} ${statusClass}`}>{statusLabel(r.status)}</span>
                </div>

                <div className={styles.queueActions}>
                  <button
                    type="button"
                    className={`${styles.btnSecondary} ${styles.btnSmall}`}
                    onClick={() => handleOpenEditReceipt(r)}
                  >
                    <Eye size={14} /> Inspect
                  </button>
                  {isPending && isOwner && (
                    <>
                      <button
                        type="button"
                        className={`${styles.btnDanger} ${styles.btnSmall}`}
                        onClick={() => handleQueueDecision(r.id, 'reject')}
                      >
                        <X size={14} /> Reject
                      </button>
                      <button
                        type="button"
                        className={`${styles.btnSuccess} ${styles.btnSmall}`}
                        onClick={() => handleQueueDecision(r.id, 'approve')}
                      >
                        <Check size={14} /> Approve
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
