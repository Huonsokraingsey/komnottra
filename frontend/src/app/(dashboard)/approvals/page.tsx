'use client';

import React from 'react';
import {
  ShieldCheck,
  CheckCheck,
  Check,
  X,
  CheckCircle2,
  AlertTriangle,
  Shield,
  Loader2,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import styles from '@/app/page.module.css';

export default function ApprovalsPage() {
  const {
    currentUser,
    approvalQueue,
    receipts,
    selectedAuditItem,
    setSelectedAuditItem,
    selectedApprovalIds,
    handleToggleSelectApproval,
    handleToggleSelectAllApprovals,
    handleQueueDecision,
    handleApproveAllQueue,
    handleApproveSelectedQueue,
    handleRejectSelectedQueue,
    isBatchApproving,
    exchangeRate,
    t,
  } = useWorkspace();

  const isOwner = currentUser?.role === 'OWNER';

  const currentMonthYear = new Date().toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  }).toUpperCase();

  const approvedCount = receipts.filter(
    (r) => r.status === 'APPROVED' || r.status === 'REIMBURSED'
  ).length;

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#8C8075', letterSpacing: '0.08em', marginBottom: '4px' }}>
            {currentMonthYear}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <h2 style={{ fontFamily: 'var(--font-primary)', fontSize: '28px', fontWeight: 800, letterSpacing: '-0.02em', color: '#1F1916', margin: 0 }}>
              {t.approvals}
            </h2>
            {isOwner ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', background: '#FEF3C7', color: '#92400E', padding: '4px 10px', borderRadius: '12px', fontSize: '11px', fontWeight: 800 }}>
                <ShieldCheck size={13} /> OWNER APPROVAL AUTHORITY
              </span>
            ) : (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', background: '#F1F5F9', color: '#475569', padding: '4px 10px', borderRadius: '12px', fontSize: '11px', fontWeight: 700 }}>
                Staff View
              </span>
            )}
          </div>
        </div>

        {isOwner && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              className={styles.btnApproveReport}
              style={{
                padding: '10px 20px',
                fontSize: '13px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                cursor: approvalQueue.length === 0 || isBatchApproving ? 'not-allowed' : 'pointer',
                opacity: approvalQueue.length === 0 || isBatchApproving ? 0.6 : 1,
              }}
              onClick={handleApproveAllQueue}
              disabled={approvalQueue.length === 0 || isBatchApproving}
            >
              {isBatchApproving ? <Loader2 size={16} className={styles.spinning} /> : <CheckCheck size={16} />}
              Approve All Claims ({approvalQueue.length})
            </button>
          </div>
        )}
      </div>

      <div className={styles.approvalsShell}>
        <div className={styles.approvalsListCard}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', gap: '8px' }}>
              <span className={styles.statusBadge} style={{ background: '#7A222B', color: '#FFF' }}>
                Needs review · {approvalQueue.length}
              </span>
              <span className={styles.statusBadge} style={{ background: '#EFE8DE', color: '#7D7168' }}>
                Approved · {approvedCount}
              </span>
            </div>

            {/* Select All Checkbox for Claims */}
            {approvalQueue.length > 0 && isOwner && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 700, color: '#1F1916', cursor: 'pointer', userSelect: 'none' }}>
                <input
                  type="checkbox"
                  checked={selectedApprovalIds.length === approvalQueue.length}
                  onChange={handleToggleSelectAllApprovals}
                  style={{ width: '15px', height: '15px', accentColor: '#7A222B', cursor: 'pointer' }}
                />
                <span>Select All ({selectedApprovalIds.length}/{approvalQueue.length})</span>
              </label>
            )}
          </div>

          {/* Batch Actions Toolbar when claims are selected */}
          {selectedApprovalIds.length > 0 && isOwner && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px', background: '#FFF7ED', border: '1px solid #FFEDD5', borderRadius: '10px', marginBottom: '12px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '12px', fontWeight: 700, color: '#9A3412' }}>{selectedApprovalIds.length} selected:</span>
              <button
                type="button"
                onClick={handleApproveSelectedQueue}
                disabled={isBatchApproving}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '5px 12px', background: '#15803D', color: '#FFF', border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
              >
                <Check size={13} /> Approve Selected ({selectedApprovalIds.length})
              </button>
              <button
                type="button"
                onClick={handleRejectSelectedQueue}
                disabled={isBatchApproving}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '5px 12px', background: '#FEE2E2', color: '#B91C1C', border: '1px solid #FECACA', borderRadius: '6px', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
              >
                <X size={13} /> Reject Selected ({selectedApprovalIds.length})
              </button>
            </div>
          )}

          {approvalQueue.length === 0 ? (
            <div style={{ padding: '32px', textAlign: 'center', color: '#137333', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
              <CheckCircle2 size={18} /> All approvals completed! Zero pending claims.
            </div>
          ) : (
            approvalQueue.map((item) => {
              const isChecked = selectedApprovalIds.includes(item.id);
              return (
                <div
                  key={item.id}
                  style={{
                    padding: '12px',
                    border: selectedAuditItem?.id === item.id ? '2px solid #7A222B' : '1px solid #EFE8DE',
                    borderRadius: '12px',
                    background: isChecked ? '#FFFDF8' : '#FFFFFF',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    transition: 'all 0.15s ease',
                    marginBottom: '8px',
                  }}
                  onClick={() => setSelectedAuditItem(item)}
                >
                  {isOwner && (
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={(e) => {
                        e.stopPropagation();
                        handleToggleSelectApproval(item.id);
                      }}
                      style={{ width: '16px', height: '16px', accentColor: '#7A222B', cursor: 'pointer' }}
                    />
                  )}
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ fontWeight: 700 }}>{item.vendor}</div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontWeight: 800 }}>{item.currency === 'USD' ? `$${item.total}` : `${item.total.toLocaleString()} ៛`}</div>
                        <div style={{ fontSize: '11px', color: '#8C8075', fontWeight: 600 }}>
                          ≈ {item.currency === 'USD' ? `${Math.round(item.total * exchangeRate).toLocaleString()} ៛` : `$${(item.total / exchangeRate).toFixed(2)}`}
                        </div>
                      </div>
                    </div>
                    <div style={{ fontSize: '12px', color: '#8C8075' }}>
                      {item.claimant} · {item.date} · {item.category}
                    </div>
                    <div style={{ fontSize: '11px', color: '#D97706', fontWeight: 700, marginTop: '4px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <AlertTriangle size={12} /> {item.flag}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className={styles.duplicateAuditCard}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#92400E', fontWeight: 700, fontSize: '14px' }}>
            <AlertTriangle size={16} /> {selectedAuditItem ? selectedAuditItem.flag : 'Select a receipt from the queue'}
          </div>
          <div style={{ fontSize: '12px', color: '#7D7168' }}>
            {selectedAuditItem ? selectedAuditItem.note : 'Click any receipt on the left to inspect audit details, claimant, and verify compliance.'}
          </div>

          {selectedAuditItem && (
            <>
              <div style={{ background: '#FFF', border: '1px solid #EFE8DE', borderRadius: '12px', padding: '16px', display: 'flex', gap: '16px', alignItems: 'center' }}>
                {selectedAuditItem.imageUrl && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={selectedAuditItem.imageUrl}
                    alt={selectedAuditItem.vendor}
                    style={{ width: '80px', height: '80px', objectFit: 'contain', background: '#FAF7F2', borderRadius: '8px', border: '1px solid #EFE8DE' }}
                    onError={(e) => {
                      const target = e.currentTarget;
                      if (target.src.includes('/uploads/') && !target.src.includes('/api/uploads/')) {
                        target.src = target.src.replace('/uploads/', '/api/uploads/');
                      }
                    }}
                  />
                )}
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px' }}>
                  <div style={{ fontSize: '15px', fontWeight: 800, color: '#1F1916' }}>{selectedAuditItem.vendor}</div>
                  <div><strong>Claimant:</strong> {selectedAuditItem.claimant}</div>
                  <div><strong>Date:</strong> {selectedAuditItem.date} · <strong>Category:</strong> {selectedAuditItem.category}</div>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: '#7A222B', marginTop: '2px', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                    <span>Total: {selectedAuditItem.currency === 'USD' ? `$${selectedAuditItem.total} USD` : `${selectedAuditItem.total.toLocaleString()} ៛ KHR`}</span>
                    <span style={{ fontSize: '12px', color: '#6A5E55', fontWeight: 600 }}>
                      (≈ {selectedAuditItem.currency === 'USD' ? `${Math.round(selectedAuditItem.total * exchangeRate).toLocaleString()} ៛ KHR` : `$${(selectedAuditItem.total / exchangeRate).toFixed(2)} USD`} @ {exchangeRate.toLocaleString()} rate)
                    </span>
                  </div>
                </div>
              </div>

              {isOwner ? (
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    className={styles.btnRetake}
                    style={{ flex: 1 }}
                    onClick={() => handleQueueDecision(selectedAuditItem.id, 'reject')}
                  >
                    Reject Claim
                  </button>
                  <button
                    className={styles.btnApproveReport}
                    style={{ flex: 1 }}
                    onClick={() => handleQueueDecision(selectedAuditItem.id, 'approve')}
                  >
                    Approve Claim
                  </button>
                </div>
              ) : (
                <div style={{ padding: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '10px', fontSize: '12px', color: '#475569', textAlign: 'center', fontWeight: 600 }}>
                  <Shield size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '4px' }} />
                  Awaiting Owner approval. Only Workspace Owners can approve claims into Reports.
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

