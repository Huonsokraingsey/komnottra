'use client';

import React, { useState } from 'react';
import { useConfirm } from '@/context/ConfirmContext';
import Link from 'next/link';
import { CheckSquare, Check, X, Eye, Camera, Loader2, Search, RotateCcw } from 'lucide-react';
import { formatDisplayDate } from '@/lib/dateUtils';
import { useUI } from '@/context/UIContext';
import { useReceiptList } from '@/hooks/useReceipts';
import { useCurrentUser } from '@/hooks/useSession';
import { useWorkspaceInfo } from '@/hooks/useWorkspaceSettings';
import { useBatchDecision, useReceiptDecision, type DecisionAction } from '@/hooks/useReceiptActions';
import styles from '@/styles/dashboard.module.css';
import t from '@/components/table/DataTable.module.css';
import { ShopName, shopLabel } from '@/components/ShopName';
import { SupplierCheckTag } from '@/components/SupplierCheck';
import { RowMenu, type RowMenuItem } from '@/components/table/RowMenu';
import type { ReceiptData } from '@/types';

type Filter = 'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL';

const statusLabel = (status: string) => status.charAt(0) + status.slice(1).toLowerCase();

const STATUS_AFTER: Record<DecisionAction, string> = { approve: 'APPROVED', reject: 'REJECTED', pending: 'PENDING' };

/** The confirmation for changing receipts' status; `wasApproved`: some of them are in the reports now. */
function confirmText(action: DecisionAction, n: number, wasApproved: boolean) {
  const what = n === 1 ? 'this receipt' : `${n} receipts`;
  const them = n === 1 ? 'It' : 'They';
  const out = wasApproved ? ` ${them} come${n === 1 ? 's' : ''} out of the reports and exports.` : '';
  if (action === 'approve') {
    return {
      title: `Approve ${what}?`,
      message: `${them} go${n === 1 ? 'es' : ''} straight into the monthly reports and exports.`,
      confirmLabel: n === 1 ? 'Approve' : `Approve ${n}`,
      tone: 'success' as const,
    };
  }
  if (action === 'reject') {
    return {
      title: `Reject ${what}?`,
      message: `${them} stay${n === 1 ? 's' : ''} out of the reports. Whoever sent ${n === 1 ? 'it' : 'them'} can see ${n === 1 ? 'it was' : 'they were'} rejected.${out}`,
      confirmLabel: n === 1 ? 'Reject' : `Reject ${n}`,
      tone: 'danger' as const,
    };
  }
  return {
    title: `Move ${what} back to waiting?`,
    message: `${them} can be approved or rejected again.${out}`,
    confirmLabel: n === 1 ? 'Move back' : `Move ${n} back`,
    tone: 'primary' as const,
  };
}

const DONE: Record<DecisionAction, (n: number) => string> = {
  approve: (n) => (n === 1 ? 'Receipt approved and added to reports!' : `Approved ${n} receipts. They are now in Reports.`),
  reject: (n) => (n === 1 ? 'Receipt rejected.' : `Rejected ${n} receipts.`),
  pending: (n) => (n === 1 ? 'Receipt moved back to waiting.' : `Moved ${n} receipts back to waiting.`),
};

/** Does the receipt match what's typed in the search box (shop, receipt no., TIN, who sent it)? */
function matches(r: ReceiptData, query: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  return [shopLabel(r.payee), r.receiptNo, r.vendorTin, r.claimant?.email, r.claimant?.name, r.expenseCode]
    .filter(Boolean)
    .some((v) => String(v).toLowerCase().includes(q));
}

export default function ApprovalsPage() {
  const { currentUser } = useCurrentUser();
  const { exchangeRate } = useWorkspaceInfo();
  const receipts = useReceiptList();
  const { handleOpenEditReceipt, setSettingsNotice } = useUI();

  // Approve / reject (owners only; the backend enforces it and its reason is shown).
  const decision = useReceiptDecision();
  const batch = useBatchDecision();
  const confirm = useConfirm();
  // Owner actions (approve, edit, change settings) are off in a locked workspace: view and export only.
  const isOwner = currentUser?.role === 'OWNER' && !currentUser?.workspaceLocked;

  const [filter, setFilter] = useState<Filter>('PENDING');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const counts: Record<Filter, number> = {
    PENDING: receipts.filter((r) => r.status === 'PENDING').length,
    APPROVED: receipts.filter((r) => r.status === 'APPROVED').length,
    REJECTED: receipts.filter((r) => r.status === 'REJECTED').length,
    ALL: receipts.length,
  };
  const shown = receipts.filter((r) => (filter === 'ALL' || r.status === filter) && matches(r, query.trim()));

  // Owners can pick any receipt shown; what's picked counts only while it's shown.
  const selectable = isOwner ? shown : [];
  const selected = selectable.filter((r) => picked.has(r.id));
  const canApprove = selected.some((r) => r.status !== 'APPROVED');
  const canReject = selected.some((r) => r.status !== 'REJECTED');
  const canSendBack = selected.some((r) => r.status !== 'PENDING');
  const busy = batch.isPending || decision.isPending;
  const allPicked = selectable.length > 0 && selected.length === selectable.length;

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAll = () => setPicked(allPicked ? new Set() : new Set(selectable.map((r) => r.id)));

  /**
   * Changes the status of these receipts (only the ones it changes). Asks first, except to
   * approve or reject a single waiting receipt from its row.
   */
  const decide = async (list: ReceiptData[], action: DecisionAction, ask = true) => {
    const target = list.filter((r) => r.status !== STATUS_AFTER[action]);
    const n = target.length;
    if (n === 0) return;
    if (ask && !(await confirm(confirmText(action, n, target.some((r) => r.status === 'APPROVED'))))) return;
    const onError = (err: Error) => setSettingsNotice(err.message, 'error');
    const onSuccess = () => {
      setPicked(new Set());
      setSettingsNotice(DONE[action](n));
    };
    if (n === 1) decision.mutate({ id: target[0].id, action }, { onSuccess, onError });
    else batch.mutate({ ids: target.map((r) => r.id), action }, { onSuccess, onError });
  };

  /** The ⋯ menu of a receipt that has been decided: decide it the other way, or back to waiting. */
  const changeItems = (r: ReceiptData): RowMenuItem[] => [
    ...(r.status !== 'APPROVED'
      ? [{ label: 'Approve', icon: <Check size={14} />, tone: 'success' as const, onSelect: () => decide([r], 'approve') }]
      : []),
    ...(r.status !== 'REJECTED'
      ? [{ label: 'Reject', icon: <X size={14} />, tone: 'danger' as const, onSelect: () => decide([r], 'reject') }]
      : []),
    { label: 'Move back to waiting', icon: <RotateCcw size={14} />, onSelect: () => decide([r], 'pending') },
  ];

  const amount = (r: ReceiptData) => {
    const isIncome = r.type === 'INCOME';
    const total = Math.abs(r.total || 0);
    const isUsd = r.currency === 'USD';
    return {
      isIncome,
      main: `${isIncome ? '+' : '−'}${isUsd ? `$${total.toFixed(2)}` : `${Math.round(total).toLocaleString()} ៛`}`,
      converted: isUsd
        ? `≈ ${Math.round(total * exchangeRate).toLocaleString()} ៛`
        : `≈ $${(total / exchangeRate).toFixed(2)}`,
    };
  };

  const statusClass = (s: string) =>
    s === 'PENDING' ? styles.tagPending : s === 'APPROVED' ? styles.tagApproved : styles.tagRejected;

  if (receipts.length === 0) {
    return (
      <div className={styles.queuePage}>
        <div className={styles.pageHeader}>
          <h1 className={styles.pageTitle}>Approvals</h1>
        </div>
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
      </div>
    );
  }

  const tabs: { id: Filter; label: string }[] = [
    { id: 'PENDING', label: 'Waiting' },
    { id: 'APPROVED', label: 'Approved' },
    { id: 'REJECTED', label: 'Rejected' },
    { id: 'ALL', label: 'All' },
  ];
  const columns = isOwner ? 9 : 8;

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
      </div>

      {/* Filters on the left; bulk actions on the right while receipts are picked */}
      <div className={t.toolbar}>
        <div className={t.toolbarRight}>
          <label className={t.search}>
            <Search size={15} aria-hidden />
            <input
              type="search"
              className={t.searchInput}
              placeholder="Search shop, TIN, receipt no. or sender"
              aria-label="Search receipts"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className={t.tabs} role="tablist" aria-label="Status">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={filter === tab.id}
                className={`${t.tab} ${filter === tab.id ? t.tabActive : ''}`}
                onClick={() => setFilter(tab.id)}
              >
                {tab.label}
                <span className={t.tabCount}>{counts[tab.id]}</span>
              </button>
            ))}
          </div>
        </div>

        {isOwner && selected.length > 0 && (
          <div className={t.toolbarRight}>
            {canSendBack && (
              <button
                type="button"
                className={`${t.bulkButton} ${t.bulkWaiting}`}
                onClick={() => decide(selected, 'pending')}
                disabled={busy}
              >
                <RotateCcw size={14} aria-hidden /> Back to waiting
              </button>
            )}
            {canReject && (
              <button
                type="button"
                className={`${t.bulkButton} ${t.bulkReject}`}
                onClick={() => decide(selected, 'reject')}
                disabled={busy}
              >
                <X size={14} aria-hidden /> Reject <span className={t.bulkCount}>{selected.filter((r) => r.status !== 'REJECTED').length}</span>
              </button>
            )}
            {canApprove && (
              <button
                type="button"
                className={`${t.bulkButton} ${t.bulkApprove}`}
                onClick={() => decide(selected, 'approve')}
                disabled={busy}
              >
                {busy ? <Loader2 size={14} className={styles.spin} aria-hidden /> : <Check size={14} aria-hidden />}
                Approve <span className={t.bulkCount}>{selected.filter((r) => r.status !== 'APPROVED').length}</span>
              </button>
            )}
          </div>
        )}
      </div>

      <div className={t.card}>
        <div className={t.scroll}>
          <table className={t.table}>
            <thead>
              <tr>
                {isOwner && (
                  <th className={t.checkCell}>
                    <input
                      type="checkbox"
                      className={t.checkbox}
                      aria-label="Pick every receipt shown"
                      checked={allPicked}
                      ref={(el) => {
                        if (el) el.indeterminate = selected.length > 0 && !allPicked;
                      }}
                      onChange={toggleAll}
                      disabled={selectable.length === 0}
                    />
                  </th>
                )}
                <th>Shop</th>
                <th className={t.hideSmall}>Sent by</th>
                <th className={t.hideSmall}>Date</th>
                <th className={t.hideSmall}>Category</th>
                <th className={t.hideSmall}>Supplier check</th>
                <th className={t.right}>Amount</th>
                <th className={t.hideSmall}>Status</th>
                <th className={t.right}>
                  <span className={t.srOnly}>Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 ? (
                <tr>
                  <td colSpan={columns} className={t.empty}>
                    {query ? `Nothing matches "${query}".` : 'Nothing here. Everything has been handled.'}
                  </td>
                </tr>
              ) : (
                shown.map((r) => {
                  const a = amount(r);
                  const isPending = r.status === 'PENDING';
                  const isPicked = picked.has(r.id);
                  return (
                    <tr
                      key={r.id}
                      className={`${t.row} ${isPicked ? t.rowSelected : ''}`}
                      onClick={() => handleOpenEditReceipt(r)}
                    >
                      {isOwner && (
                        <td className={t.checkCell} onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            className={t.checkbox}
                            aria-label={`Pick ${shopLabel(r.payee)}`}
                            checked={isPicked}
                            onChange={() => toggle(r.id)}
                          />
                        </td>
                      )}
                      <td>
                        <span className={t.name}>
                          <ShopName name={r.payee} />
                        </span>
                        {r.receiptNo && <span className={t.sub}>#{r.receiptNo}</span>}
                        {/* Phones: the date and supplier check go under the shop */}
                        <span className={`${t.sub} ${t.showSmall}`}>{formatDisplayDate(r.date)}</span>
                        <span className={t.showSmall}>
                          <SupplierCheckTag check={r.supplierCheck} />
                        </span>
                      </td>
                      <td className={t.hideSmall}>
                        <span className={t.sub}>{r.claimant?.name || r.claimant?.email || '—'}</span>
                      </td>
                      <td className={`${t.nowrap} ${t.hideSmall}`}>{formatDisplayDate(r.date)}</td>
                      <td className={t.hideSmall}>
                        <span className={`${styles.tag} ${styles.tagNeutral}`}>{r.expenseCode || 'General'}</span>
                      </td>
                      <td className={t.hideSmall}>
                        {r.vendorTin ? (
                          <>
                            <span className={t.sub}>{r.vendorTin}</span>
                            <SupplierCheckTag check={r.supplierCheck} />
                          </>
                        ) : (
                          <span className={t.sub}>No TIN</span>
                        )}
                      </td>
                      <td className={t.right}>
                        <span className={`${t.amount} ${a.isIncome ? t.amountIncome : ''}`}>{a.main}</span>
                        <span className={`${t.sub} ${t.nowrap}`}>{a.converted}</span>
                        <span className={t.showSmall}>
                          <span className={`${styles.tag} ${statusClass(r.status)}`}>{statusLabel(r.status)}</span>
                        </span>
                      </td>
                      <td className={t.hideSmall}>
                        <span className={`${styles.tag} ${statusClass(r.status)}`}>{statusLabel(r.status)}</span>
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <div className={t.actions}>
                          <button
                            type="button"
                            className={`${t.iconButton} ${t.hideSmall}`}
                            onClick={() => handleOpenEditReceipt(r)}
                            title="Inspect"
                            aria-label={`Inspect ${shopLabel(r.payee)}`}
                          >
                            <Eye size={15} />
                          </button>
                          {isPending && isOwner && (
                            <>
                              <button
                                type="button"
                                className={`${t.iconButton} ${t.iconReject}`}
                                onClick={() => decide([r], 'reject', false)}
                                disabled={busy}
                                title="Reject"
                                aria-label={`Reject ${shopLabel(r.payee)}`}
                              >
                                <X size={15} />
                              </button>
                              <button
                                type="button"
                                className={`${t.iconButton} ${t.iconApprove}`}
                                onClick={() => decide([r], 'approve', false)}
                                disabled={busy}
                                title="Approve"
                                aria-label={`Approve ${shopLabel(r.payee)}`}
                              >
                                <Check size={15} />
                              </button>
                            </>
                          )}
                          {!isPending && isOwner && (
                            <RowMenu label={`Change the status of ${shopLabel(r.payee)}`} items={changeItems(r)} />
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className={t.footer}>
          <span>
            {isOwner && selectable.length > 0
              ? `${selected.length} of ${selectable.length} picked`
              : `${shown.length} receipt${shown.length === 1 ? '' : 's'}`}
          </span>
          <span>Click a row to inspect it</span>
        </div>
      </div>
    </div>
  );
}
