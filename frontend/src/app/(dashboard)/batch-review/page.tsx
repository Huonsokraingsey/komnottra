'use client';

import React from 'react';
import Link from 'next/link';
import {
  Camera,
  CheckCircle2,
  Trash2,
  Receipt,
  ChevronRight,
  Loader2,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import styles from '@/app/page.module.css';

export default function BatchReviewPage() {
  const {
    parsedBatchReceipts,
    selectedBatchIds,
    handleToggleSelectAllBatch,
    handleToggleSelectOneBatch,
    handleDeleteDraftReceipt,
    handleDeleteSelectedBatch,
    handleSubmitBatchForApproval,
    isSubmittingBatch,
    handleOpenEditReceipt,
    exchangeRate,
  } = useWorkspace();

  return (
    <div className={styles.batchReviewContainer}>
      {/* Header Card */}
      <div className={styles.batchReviewHeaderCard}>
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', background: '#FEF3C7', color: '#92400E', padding: '4px 10px', borderRadius: '12px', fontSize: '11px', fontWeight: 800, marginBottom: '8px' }}>
            DRAFT RECEIPTS ({parsedBatchReceipts.length})
          </div>
          <h2 style={{ fontFamily: 'var(--font-primary)', fontSize: '24px', fontWeight: 800, color: '#1F1916', margin: 0 }}>
            Review Extracted Receipts
          </h2>
          <p style={{ margin: '6px 0 0 0', fontSize: '13px', color: '#6A5E55', maxWidth: '580px', lineHeight: 1.5 }}>
            Click any receipt to inspect and edit details. Delete unwanted items, select receipts with checkboxes, and click <strong>Submit for Review</strong> to send them to Approvals.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <Link
            href="/scan"
            className={styles.btnSecondarySm}
            style={{ textDecoration: 'none', padding: '10px 16px', fontSize: '13px', display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}
          >
            <Camera size={15} /> Add More
          </Link>
          <button
            type="button"
            className={styles.btnApproveReport}
            style={{
              padding: '10px 20px',
              fontSize: '13px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              cursor: selectedBatchIds.length === 0 || isSubmittingBatch ? 'not-allowed' : 'pointer',
              opacity: selectedBatchIds.length === 0 || isSubmittingBatch ? 0.6 : 1,
            }}
            onClick={handleSubmitBatchForApproval}
            disabled={selectedBatchIds.length === 0 || isSubmittingBatch}
          >
            {isSubmittingBatch ? <Loader2 size={16} className={styles.spinning} /> : <CheckCircle2 size={16} />}
            Submit for Review ({selectedBatchIds.length})
          </button>
        </div>

        {/* Batch Selection & Action Toolbar */}
        <div className={styles.batchReviewToolbar}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 700, color: '#1F1916', userSelect: 'none' }}>
              <input
                type="checkbox"
                checked={parsedBatchReceipts.length > 0 && selectedBatchIds.length === parsedBatchReceipts.length}
                onChange={handleToggleSelectAllBatch}
                style={{ width: '16px', height: '16px', accentColor: '#7A222B', cursor: 'pointer' }}
              />
              <span>Select All ({selectedBatchIds.length}/{parsedBatchReceipts.length} selected)</span>
            </label>
          </div>
          {selectedBatchIds.length > 0 && (
            <button
              type="button"
              onClick={handleDeleteSelectedBatch}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 12px', fontSize: '12px', fontWeight: 700, color: '#DC2626', background: '#FEE2E2', border: '1px solid #FECACA', borderRadius: '8px', cursor: 'pointer' }}
            >
              <Trash2 size={14} /> Delete Selected ({selectedBatchIds.length})
            </button>
          )}
        </div>
      </div>

      {/* Grid of Parsed Receipts */}
      {parsedBatchReceipts.length === 0 ? (
        <div style={{ background: '#FFF', border: '1px solid #EFE8DE', borderRadius: '16px', padding: '48px 24px', textAlign: 'center' }}>
          <Receipt size={40} color="#A89F91" style={{ margin: '0 auto 12px auto' }} />
          <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0, color: '#1F1916' }}>No draft receipts remaining</h3>
          <p style={{ fontSize: '13px', color: '#8C8075', margin: '6px 0 18px 0' }}>All receipts have been submitted for review or removed.</p>
          <Link
            href="/scan"
            className={styles.btnScanGold}
            style={{ textDecoration: 'none', display: 'inline-flex', width: 'auto', padding: '10px 20px', margin: '0 auto' }}
          >
            <Camera size={16} /> Scan More Receipts
          </Link>
        </div>
      ) : (
        <div className={styles.batchResultsGrid}>
          {parsedBatchReceipts.map((r, idx) => {
            const isSelected = selectedBatchIds.includes(r.id);
            return (
              <div
                key={r.id || idx}
                className={`${styles.batchReceiptCard} ${isSelected ? styles.batchReceiptCardSelected : ''}`}
                onClick={() => handleOpenEditReceipt(r)}
                title="Click to inspect photo &amp; edit receipt details"
              >
                {/* Selection Checkbox */}
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={(e) => {
                    e.stopPropagation();
                    handleToggleSelectOneBatch(r.id);
                  }}
                  className={styles.batchReceiptCardCheckbox}
                  title="Select / deselect for review"
                />

                {/* Top-Right Delete Action */}
                <div
                  className={styles.batchReceiptTopActions}
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className={styles.batchReceiptDeleteBtn}
                    onClick={() => handleDeleteDraftReceipt(r.id)}
                    title="Delete this draft receipt"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>

                <div className={styles.batchReceiptThumb}>
                  {r.imageUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={r.imageUrl}
                      alt={r.payee}
                      className={styles.batchReceiptImg}
                      onError={(e) => {
                        const target = e.currentTarget;
                        if (target.src.includes('/uploads/') && !target.src.includes('/api/uploads/')) {
                          target.src = target.src.replace('/uploads/', '/api/uploads/');
                        }
                      }}
                    />
                  ) : (
                    <Receipt size={28} color="#A89F91" />
                  )}
                </div>
                <div className={styles.batchReceiptInfo}>
                  <div>
                    <div className={styles.batchReceiptVendor}>{r.payee || 'Unknown Payee'}</div>
                    <div className={styles.batchReceiptMeta}>
                      {r.date} · {r.expenseCode || 'General'}
                    </div>
                  </div>

                  <div>
                    <div className={styles.batchReceiptAmount}>
                      <div>{r.currency === 'USD' ? `$${Number(r.total).toFixed(2)}` : `${Number(r.total).toLocaleString()} ៛`}</div>
                      <div className={styles.batchReceiptSecondaryAmount}>
                        ≈ {r.currency === 'USD'
                          ? `${Math.round(r.total * exchangeRate).toLocaleString()} ៛`
                          : `$${(r.total / exchangeRate).toFixed(2)}`}
                      </div>
                    </div>
                    <div className={styles.batchReceiptEditPrompt}>
                      <span>Inspect &amp; Edit</span>
                      <ChevronRight size={12} />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

