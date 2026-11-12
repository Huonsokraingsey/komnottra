'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  CheckSquare,
  CheckCircle,
  XCircle,
  ShieldCheck,
  Check,
  X,
  Eye,
  Camera,
  Loader2,
  CheckCheck,
  Receipt,
  AlertTriangle,
} from 'lucide-react';
import { useUI } from '@/context/UIContext';
import { useReceiptList } from '@/hooks/useReceipts';
import { useCurrentUser } from '@/hooks/useSession';
import { useWorkspaceInfo } from '@/hooks/useWorkspaceSettings';
import { useBatchDecision, useReceiptDecision } from '@/hooks/useReceiptActions';
import styles from '@/styles/dashboard.module.css';

export default function ApprovalsPage() {
  const { currentUser } = useCurrentUser();
  const { exchangeRate } = useWorkspaceInfo();
  const receipts = useReceiptList();
  const { handleOpenEditReceipt, setSettingsNotice } = useUI();

  // Approve / reject (owners only; the backend enforces it and its reason is shown).
  const decision = useReceiptDecision();
  const batch = useBatchDecision();
  const isBatchApproving = batch.isPending;

  const handleQueueDecision = (id: string, action: 'approve' | 'reject') => {
    decision.mutate(
      { id, action },
      {
        onSuccess: () =>
          setSettingsNotice(action === 'approve' ? 'Receipt approved and added to reports!' : 'Receipt claim rejected.'),
        onError: (err) => setSettingsNotice(err.message),
      }
    );
  };

  const handleApproveAllQueue = () => {
    const ids = receipts.filter((r) => r.status === 'PENDING').map((r) => r.id);
    if (ids.length === 0) return;
    const n = ids.length;
    if (!window.confirm(`Approve all ${n} pending claim${n > 1 ? 's' : ''}? They will immediately be added to the monthly reports.`)) {
      return;
    }
    batch.mutate(
      { ids, action: 'approve' },
      {
        onSuccess: () => setSettingsNotice(`Approved ${n} claim${n > 1 ? 's' : ''}. They are now in Reports.`),
        onError: (err) => setSettingsNotice(err.message),
      }
    );
  };

  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('PENDING');
  const isOwner = currentUser?.role === 'OWNER';

  const pendingReceipts = receipts.filter((r) => r.status === 'PENDING');
  const approvedReceipts = receipts.filter((r) => r.status === 'APPROVED' || r.status === 'REIMBURSED');
  const rejectedReceipts = receipts.filter((r) => r.status === 'REJECTED');

  const filteredReceipts = receipts.filter((r) => {
    if (filter === 'ALL') return true;
    if (filter === 'PENDING') return r.status === 'PENDING';
    if (filter === 'APPROVED') return r.status === 'APPROVED' || r.status === 'REIMBURSED';
    if (filter === 'REJECTED') return r.status === 'REJECTED';
    return true;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Title & Filter Tabs Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '14px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <h1 style={{ fontSize: '24px', fontWeight: 800, margin: '0 0 6px 0', color: '#1F1916' }}>
              Finance Approvals Queue
            </h1>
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
          <p style={{ margin: 0, color: '#6B5E55', fontSize: '14px' }}>
            Review and approve team receipts before they enter the official tax ledger.
          </p>
        </div>

        {/* Action Controls & Filter Pills */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {isOwner && pendingReceipts.length > 1 && (
            <button
              type="button"
              onClick={handleApproveAllQueue}
              disabled={isBatchApproving}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                background: '#15803D',
                color: '#FFFFFF',
                border: 'none',
                padding: '8px 16px',
                borderRadius: '8px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: isBatchApproving ? 'not-allowed' : 'pointer',
                boxShadow: '0 2px 6px rgba(21, 128, 61, 0.25)',
              }}
            >
              {isBatchApproving ? <Loader2 size={14} className={styles.spinning} /> : <CheckCheck size={14} />}
              Approve All ({pendingReceipts.length})
            </button>
          )}

          <div style={{ background: '#FFFFFF', padding: '4px', borderRadius: '10px', border: '1px solid #EFE8DE', display: 'flex', gap: '4px' }}>
            {(
              [
                { id: 'PENDING', label: `Pending (${pendingReceipts.length})` },
                { id: 'APPROVED', label: `Approved (${approvedReceipts.length})` },
                { id: 'REJECTED', label: `Rejected (${rejectedReceipts.length})` },
                { id: 'ALL', label: `All (${receipts.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                style={{
                  border: 'none',
                  background: filter === tab.id ? '#7A222B' : 'transparent',
                  color: filter === tab.id ? '#FFFFFF' : '#6B5E55',
                  padding: '6px 14px',
                  borderRadius: '8px',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Receipts List */}
      {receipts.length === 0 ? (
        <div style={{ background: '#FFFFFF', padding: '56px 24px', textAlign: 'center', borderRadius: '14px', border: '1px solid #EFE8DE' }}>
          <div
            style={{
              width: '52px',
              height: '52px',
              borderRadius: '50%',
              background: '#F8F5EE',
              border: '1px solid #EFE8DE',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#7A222B',
              margin: '0 auto 14px auto',
            }}
          >
            <CheckSquare size={26} />
          </div>
          <div style={{ fontSize: '16px', fontWeight: 800, color: '#1F1916' }}>
            Approval Queue Empty
          </div>
          <div style={{ fontSize: '13px', color: '#6B5E55', marginTop: '6px', maxWidth: '340px', margin: '6px auto 16px auto', lineHeight: 1.5 }}>
            No receipts submitted yet. Scan or upload receipts to begin tracking and approvals.
          </div>
          <Link
            href="/scan"
            style={{
              background: '#7A222B',
              color: '#FFFFFF',
              padding: '9px 18px',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 700,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              boxShadow: '0 2px 8px rgba(122, 34, 43, 0.2)',
            }}
          >
            <Camera size={15} /> Scan a Receipt
          </Link>
        </div>
      ) : filteredReceipts.length === 0 ? (
        <div style={{ background: '#FFFFFF', padding: '48px 24px', textAlign: 'center', borderRadius: '14px', border: '1px solid #EFE8DE' }}>
          <CheckCircle size={40} color="#10B981" style={{ margin: '0 auto 12px auto' }} />
          <div style={{ fontSize: '16px', fontWeight: 800, color: '#1F1916' }}>
            No receipts found in this tab
          </div>
          <div style={{ fontSize: '13px', color: '#8C8075', marginTop: '4px' }}>
            All items in this category have been processed.
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {filteredReceipts.map((r) => {
            const isPending = r.status === 'PENDING';
            const isApproved = r.status === 'APPROVED' || r.status === 'REIMBURSED';
            const isIncome = r.type === 'INCOME';
            const totalNum = Math.abs(r.total || 0);
            const isUsd = r.currency === 'USD';
            const formattedTotal = isUsd
              ? `${isIncome ? '+' : '−'}$${totalNum.toFixed(2)}`
              : `${isIncome ? '+' : '−'}${Math.round(totalNum).toLocaleString()} ៛`;

            const converted = isUsd
              ? `≈ ${Math.round(totalNum * exchangeRate).toLocaleString()} ៛`
              : `≈ $${(totalNum / exchangeRate).toFixed(2)}`;

            return (
              <div
                key={r.id}
                style={{
                  background: '#FFFFFF',
                  borderRadius: '12px',
                  border: '1px solid #EFE8DE',
                  padding: '16px 20px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '16px',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.02)',
                }}
              >
                {/* Left: Icon & Meta */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: '240px' }}>
                  <div
                    style={{
                      width: '42px',
                      height: '42px',
                      borderRadius: '10px',
                      background: '#F8F5EE',
                      border: '1px solid #E2D9CD',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: isIncome ? '#0D9488' : '#7A222B',
                      flexShrink: 0,
                    }}
                  >
                    <Receipt size={20} />
                  </div>
                  <div>
                    <div style={{ fontSize: '15px', fontWeight: 800, color: '#1F1916', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span>{r.payee || 'Unknown Vendor'}</span>
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: 800,
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background: isIncome ? '#CCFBF1' : '#FCE8E6',
                          color: isIncome ? '#0F766E' : '#991B1B',
                        }}
                      >
                        {isIncome ? 'INCOME' : 'EXPENSE'}
                      </span>
                    </div>
                    <div style={{ fontSize: '12px', color: '#6B5E55', marginTop: '2px' }}>
                      {r.date} · #{r.receiptNo || '—'} · {r.expenseCode || 'General'}
                      {r.claimant?.email && ` · ${r.claimant.email}`}
                    </div>
                  </div>
                </div>

                {/* Right: Amount & Actions */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '20px', marginLeft: 'auto' }}>
                  {/* Amount Block */}
                  <div style={{ textAlign: 'right' }}>
                    <div
                      style={{
                        fontSize: '17px',
                        fontWeight: 800,
                        color: isIncome ? '#0F766E' : '#991B1B',
                        letterSpacing: '-0.02em',
                      }}
                    >
                      {formattedTotal}
                    </div>
                    <div style={{ fontSize: '11px', color: '#8C8075', fontWeight: 600 }}>
                      {converted}
                    </div>
                  </div>

                  {/* Status Pill */}
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 800,
                      padding: '4px 10px',
                      borderRadius: '12px',
                      background: isPending ? '#FEF3C7' : isApproved ? '#DCFCE7' : '#FEE2E2',
                      color: isPending ? '#92400E' : isApproved ? '#166534' : '#B91C1C',
                    }}
                  >
                    {r.status}
                  </span>

                  {/* Action Buttons */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {/* Eye button: Opens the 2-block modal with big photo & editable fields */}
                    <button
                      type="button"
                      onClick={() => handleOpenEditReceipt(r)}
                      title="Inspect & Edit Receipt"
                      style={{
                        background: '#F8F5EE',
                        border: '1px solid #E2D9CD',
                        color: '#6B5E55',
                        padding: '8px 12px',
                        borderRadius: '8px',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        fontSize: '12px',
                        fontWeight: 700,
                        transition: 'all 0.15s ease',
                      }}
                    >
                      <Eye size={15} /> Inspect
                    </button>

                    {/* Quick Approve & Reject for Owners on Pending items */}
                    {isPending && isOwner && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleQueueDecision(r.id, 'reject')}
                          title="Reject Claim"
                          style={{
                            background: '#FEE2E2',
                            border: '1px solid #FECACA',
                            color: '#B91C1C',
                            padding: '8px 12px',
                            borderRadius: '8px',
                            fontSize: '12px',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          <X size={14} /> Reject
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQueueDecision(r.id, 'approve')}
                          title="Approve Claim"
                          style={{
                            background: '#15803D',
                            border: 'none',
                            color: '#FFFFFF',
                            padding: '8px 16px',
                            borderRadius: '8px',
                            fontSize: '12px',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            boxShadow: '0 2px 6px rgba(21, 128, 61, 0.25)',
                          }}
                        >
                          <Check size={14} /> Approve
                        </button>
                      </>
                    )}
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
