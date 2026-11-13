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

      {/* Receipts Table */}
      <div style={{ background: 'var(--surface)', borderRadius: '14px', border: '1px solid var(--border)', overflow: 'hidden' }}>
        <div style={{ padding: '18px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <h2 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: 'var(--ink)' }}>Transactions</h2>
            <div style={{ fontSize: '12px', color: 'var(--text-3)', marginTop: '2px' }}>
              Tap any receipt to inspect the line items, VAT, and breakdown
            </div>
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
            <thead>
              <tr style={{ background: 'var(--surface-muted)', borderBottom: '1px solid var(--border)', color: 'var(--text-2)', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                <th style={{ padding: '12px 16px' }}>Date</th>
                <th style={{ padding: '12px 16px' }}>Vendor / Payee</th>
                <th style={{ padding: '12px 16px' }}>Type</th>
                <th style={{ padding: '12px 16px' }}>TIN Status</th>
                <th style={{ padding: '12px 16px' }}>Category</th>
                <th style={{ padding: '12px 16px' }}>Status</th>
                <th style={{ padding: '12px 16px', textAlign: 'right' }}>Amount</th>
                <th style={{ padding: '12px 16px', textAlign: 'center' }}>Inspect</th>
              </tr>
            </thead>
            <tbody>
              {receipts.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '56px 20px', color: 'var(--text-3)', background: 'var(--surface)' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', maxWidth: '360px', margin: '0 auto' }}>
                      <div style={{ width: '52px', height: '52px', borderRadius: '50%', background: 'var(--surface-muted)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--brand)' }}>
                        <Receipt size={24} />
                      </div>
                      <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--ink)' }}>No Transactions Yet</div>
                      <div style={{ fontSize: '13px', color: 'var(--text-2)', lineHeight: 1.5 }}>
                        Your ledger is clean. Scan or upload a receipt to begin tracking your expenses.
                      </div>
                      <Link
                        href="/scan"
                        style={{ marginTop: '6px', background: 'var(--brand)', color: 'var(--surface)', padding: '9px 18px', borderRadius: '8px', fontSize: '13px', fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '6px', boxShadow: '0 2px 8px rgba(122, 34, 43, 0.2)' }}
                      >
                        <Camera size={15} /> Scan Receipt
                      </Link>
                    </div>
                  </td>
                </tr>
              ) : (
                receipts.map((r, idx) => {
                  const isApproved = r.status === 'APPROVED' || r.status === 'REIMBURSED';
                  const isIncome = r.type === 'INCOME';
                  const hasTin = Boolean(r.vendorTin && r.vendorTin !== '—');
                  return (
                    <tr
                      key={r.id || idx}
                      onClick={() => handleOpenEditReceipt(r)}
                      style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer', transition: 'background 0.15s ease', backgroundColor: idx % 2 === 0 ? 'var(--surface)' : 'var(--surface-subtle)' }}
                    >
                      <td style={{ padding: '14px 16px', whiteSpace: 'nowrap', color: 'var(--text-2)' }}>{r.date}</td>
                      <td style={{ padding: '14px 16px' }}>
                        <div style={{ fontWeight: 700, color: 'var(--ink)' }}>{r.payee}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-3)' }}>#{r.receiptNo || '—'}</div>
                      </td>
                      <td style={{ padding: '14px 16px' }}>
                        <span style={{ fontSize: '11px', fontWeight: 800, padding: '3px 8px', borderRadius: '6px', background: isIncome ? 'var(--success-bg)' : 'var(--danger-bg)', color: isIncome ? 'var(--teal)' : 'var(--brand)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          {isIncome ? (
                            <>
                              <ArrowDownLeft size={11} /> Income
                            </>
                          ) : (
                            <>
                              <ArrowUpRight size={11} /> Expense
                            </>
                          )}
                        </span>
                      </td>
                      <td style={{ padding: '14px 16px' }}>
                        {hasTin ? (
                          <span style={{ fontSize: '11px', color: 'var(--teal)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                            <ShieldCheck size={13} /> {r.vendorTin}
                          </span>
                        ) : (
                          <span style={{ fontSize: '11px', color: 'var(--text-3)' }}>Unregistered</span>
                        )}
                      </td>
                      <td style={{ padding: '14px 16px' }}>
                        <span style={{ background: 'var(--surface-muted)', color: 'var(--text-2)', fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '6px' }}>
                          {r.expenseCode || 'General'}
                        </span>
                      </td>
                      <td style={{ padding: '14px 16px' }}>
                        <span style={{ fontSize: '11px', fontWeight: 800, padding: '3px 8px', borderRadius: '6px', background: isApproved ? 'var(--success-bg)' : r.status === 'REJECTED' ? 'var(--danger-bg)' : 'var(--warning-bg)', color: isApproved ? 'var(--success)' : r.status === 'REJECTED' ? 'var(--danger)' : 'var(--warning)' }}>
                          {r.status}
                        </span>
                      </td>
                      <td style={{ padding: '14px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ fontWeight: 800, color: isIncome ? 'var(--teal)' : 'var(--ink)' }}>
                          {isIncome ? '+' : '-'}
                          {r.currency === 'USD' ? `$${r.total.toFixed(2)}` : `${r.total.toLocaleString()} ៛`}
                        </div>
                        <div style={{ fontSize: '10px', color: 'var(--text-3)' }}>
                          {r.currency === 'USD'
                            ? `≈ ${(r.total * exchangeRate).toLocaleString()} ៛`
                            : `≈ $${(r.total / exchangeRate).toFixed(2)}`}
                        </div>
                      </td>
                      <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                        <button className={`${styles.btnLink}`} type="button">
                          Inspect →
                        </button>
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
