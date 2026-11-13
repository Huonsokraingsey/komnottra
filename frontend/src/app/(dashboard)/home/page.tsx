'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Camera,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Receipt,
  ArrowUpRight,
  ArrowDownLeft,
} from 'lucide-react';
import { useUI } from '@/context/UIContext';
import { useReceiptList } from '@/hooks/useReceipts';
import { useCurrentUser } from '@/hooks/useSession';
import { useWorkspaceInfo } from '@/hooks/useWorkspaceSettings';
import { useUpdateWorkspace } from '@/hooks/useWorkspaceSettings';
import styles from '@/styles/dashboard.module.css';
import { formatDisplayDate } from '@/lib/dateUtils';
import { ReceiptRowList, statusTagClass, statusLabel, formatAmount } from '@/components/ReceiptRowList';

const usd = (n: number) =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const khr = (n: number) => `${Math.round(n).toLocaleString()} ៛`;

export default function DashboardHomePage() {
  const { currentUser } = useCurrentUser();
  const { workspaceSettings, exchangeRate, isBaseUsd } = useWorkspaceInfo();
  const receipts = useReceiptList();
  const { handleOpenEditReceipt, setSettingsNotice } = useUI();
  const isOwner = currentUser?.role === 'OWNER';
  const updateWorkspace = useUpdateWorkspace();

  // The rate box keeps what's typed and saves when you leave it or press Enter.
  const [rateDraft, setRateDraft] = useState<string>(String(exchangeRate));
  useEffect(() => setRateDraft(String(exchangeRate)), [exchangeRate]);

  // Totals use approved/reimbursed receipts only, converted at the active rate
  const approved = receipts.filter((r) => r.status === 'APPROVED' || r.status === 'REIMBURSED');
  const sumIn = (list: typeof receipts, target: 'KHR' | 'USD') =>
    list.reduce((acc, r) => {
      if (r.currency === target) return acc + r.total;
      return acc + (target === 'KHR' ? r.total * exchangeRate : r.total / exchangeRate);
    }, 0);
  const expenses = approved.filter((r) => r.type !== 'INCOME');
  const income = approved.filter((r) => r.type === 'INCOME');

  const totalExpenseKhr = sumIn(expenses, 'KHR');
  const totalExpenseUsd = sumIn(expenses, 'USD');
  const totalIncomeKhr = sumIn(income, 'KHR');
  const totalIncomeUsd = sumIn(income, 'USD');
  const approvedCount = approved.length;
  const pendingCount = receipts.filter((r) => r.status === 'PENDING').length;

  const displayIncome = isBaseUsd ? usd(totalIncomeUsd) : khr(totalIncomeKhr);
  const subIncome = isBaseUsd ? `≈ ${khr(totalIncomeKhr)}` : `≈ $${totalIncomeUsd.toFixed(2)}`;
  const displayExpense = isBaseUsd ? usd(totalExpenseUsd) : khr(totalExpenseKhr);
  const subExpense = isBaseUsd ? `≈ ${khr(totalExpenseKhr)}` : `≈ $${totalExpenseUsd.toFixed(2)}`;

  // Workspace-level settings (unchanged behaviour from the previous Home page)
  // Owners only (the backend enforces it); a refused change goes back automatically.
  const onSaveError = (err: Error) => setSettingsNotice(err.message);

  const setBaseCurrency = (currency: 'KHR' | 'USD') => {
    if (!isOwner || currency === workspaceSettings.baseCurrency) return;
    updateWorkspace.mutate({ baseCurrency: currency }, { onError: onSaveError });
  };

  const saveExchangeRate = () => {
    const rate = parseFloat(rateDraft);
    if (!Number.isFinite(rate) || rate < 1) {
      setRateDraft(String(exchangeRate)); // not a valid rate: put the saved one back
      return;
    }
    if (rate === exchangeRate) return;
    updateWorkspace.mutate({ exchangeRate: rate, rateMode: 'MANUAL' }, { onError: onSaveError });
  };

  const baseCurrency = workspaceSettings.baseCurrency === 'USD' ? 'USD' : 'KHR';

  const emptyState = (
    <div className={styles.emptyState}>
      <div className={styles.emptyStateIcon}>
        <Receipt size={24} />
      </div>
      <div className={styles.emptyStateTitle}>No transactions yet</div>
      <div className={styles.emptyStateText}>Scan or upload a receipt to start tracking your expenses.</div>
      <Link href="/scan" className={styles.btnPrimary} style={{ marginTop: '16px' }}>
        <Camera size={15} /> Scan a receipt
      </Link>
    </div>
  );

  return (
    <div className={styles.homeContainer}>
      {/* Header Controls: Currency Toggle & Exchange Rate */}
      <div className={styles.exchangeRateCard}>
        <div className={styles.exchangeRateTitle}>Exchange rate</div>

        <div className={styles.exchangeRateControls}>
          {/* Currency Toggle */}
          <div className={styles.currencyToggle}>
            <button
              type="button"
              onClick={() => setBaseCurrency('KHR')}
              disabled={!isOwner}
              title={isOwner ? undefined : 'Only workspace owners can change this'}
              className={`${styles.currencyToggleBtn} ${baseCurrency === 'KHR' ? styles.currencyToggleBtnActive : ''}`}
            >
              ៛ Khmer Riel
            </button>
            <button
              type="button"
              onClick={() => setBaseCurrency('USD')}
              disabled={!isOwner}
              title={isOwner ? undefined : 'Only workspace owners can change this'}
              className={`${styles.currencyToggleBtn} ${baseCurrency === 'USD' ? styles.currencyToggleBtnActive : ''}`}
            >
              $ US Dollar
            </button>
          </div>

          {/* Live Rate Box */}
          <div className={styles.liveRateBox}>
            <span style={{ color: 'var(--text-3)', fontWeight: 600 }}>1$ =</span>
            <input
              type="number"
              aria-label="Exchange rate in riel per US dollar"
              inputMode="decimal"
              value={rateDraft}
              onChange={(e) => setRateDraft(e.target.value)}
              onBlur={saveExchangeRate}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
              disabled={!isOwner}
              title={isOwner ? undefined : 'Only workspace owners can change this'}
              style={{
                width: '56px',
                border: 'none',
                background: 'transparent',
                fontWeight: 800,
                color: 'var(--brand)',
                textAlign: 'right',
                outline: 'none',
              }}
            />
            <span style={{ color: 'var(--text-3)', fontWeight: 700 }}>៛</span>
          </div>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className={styles.kpiGrid}>
        {/* Total Income */}
        <div className={styles.kpiCard}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-3)', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase' }}>Total Income</span>
            <ArrowDownLeft size={16} color="#0F766E" />
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--teal)' }}>{displayIncome}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-3)', marginTop: '4px' }}>{subIncome}</div>
        </div>

        {/* Total Expenses */}
        <div className={styles.kpiCard}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-3)', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase' }}>Total Expenses</span>
            <ArrowUpRight size={16} color="#7A222B" />
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--brand)' }}>{displayExpense}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-3)', marginTop: '4px' }}>{subExpense}</div>
        </div>

        {/* Approved Receipts */}
        <div className={styles.kpiCard}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-3)', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase' }}>Approved Receipts</span>
            <CheckCircle2 size={16} color="#137333" />
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--ink)' }}>{approvedCount} Receipts</div>
        </div>

        {/* Pending Approvals */}
        <div className={styles.kpiCard}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-3)', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase' }}>Pending Approvals</span>
            <AlertCircle size={16} color="#F59E0B" />
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: pendingCount > 0 ? 'var(--warning)' : 'var(--ink)' }}>
            {pendingCount} Pending
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-3)', marginTop: '4px' }}>
            <Link href="/approvals" style={{ color: 'var(--brand)', fontWeight: 700, textDecoration: 'none' }}>
              Review queue →
            </Link>
          </div>
        </div>
      </div>

      {/* Transactions */}
      <div className={styles.dataCard}>
        <div className={styles.dataCardHead}>
          <h2 className={styles.dataCardTitle}>Transactions</h2>
          <div className={styles.dataCardSub}>Tap a receipt to see its photo, line items and VAT</div>
        </div>

        <ReceiptRowList receipts={receipts} onOpen={handleOpenEditReceipt} empty={emptyState} />

        <div className={`${styles.dataTableScroll} ${styles.desktopOnly}`}>
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>Date</th>
                <th>Vendor / Payee</th>
                <th>Type</th>
                <th>TIN</th>
                <th>Category</th>
                <th>Status</th>
                <th className={styles.alignRight}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {receipts.length === 0 ? (
                <tr>
                  <td colSpan={7}>{emptyState}</td>
                </tr>
              ) : (
                receipts.map((r) => {
                  const isIncome = r.type === 'INCOME';
                  const hasTin = Boolean(r.vendorTin && r.vendorTin !== '—');
                  return (
                    <tr key={r.id} className={styles.clickableRow} onClick={() => handleOpenEditReceipt(r)}>
                      <td style={{ whiteSpace: 'nowrap', color: 'var(--text-2)' }}>{formatDisplayDate(r.date)}</td>
                      <td>
                        <div style={{ fontWeight: 700 }}>{r.payee}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-3)' }}>#{r.receiptNo || '—'}</div>
                      </td>
                      <td>
                        <span className={`${styles.tag} ${isIncome ? styles.tagIncome : styles.tagExpense}`}>
                          {isIncome ? <ArrowDownLeft size={11} /> : <ArrowUpRight size={11} />}
                          {isIncome ? 'Income' : 'Expense'}
                        </span>
                      </td>
                      <td>
                        {hasTin ? (
                          <span style={{ fontSize: '12px', color: 'var(--teal)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                            <ShieldCheck size={13} /> {r.vendorTin}
                          </span>
                        ) : (
                          <span style={{ fontSize: '12px', color: 'var(--text-3)' }}>Unregistered</span>
                        )}
                      </td>
                      <td>
                        <span className={`${styles.tag} ${styles.tagNeutral}`}>{r.expenseCode || 'General'}</span>
                      </td>
                      <td>
                        <span className={`${styles.tag} ${statusTagClass(r.status)}`}>{statusLabel(r.status)}</span>
                      </td>
                      <td className={styles.alignRight} style={{ whiteSpace: 'nowrap' }}>
                        <div className={isIncome ? styles.batchCardAmountIncome : styles.batchCardAmountExpense}>
                          {formatAmount(r)}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-3)' }}>
                          {r.currency === 'USD'
                            ? `≈ ${Math.round(r.total * exchangeRate).toLocaleString()} ៛`
                            : `≈ $${(r.total / exchangeRate).toFixed(2)}`}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
