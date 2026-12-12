'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Camera,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Receipt,
  ArrowUpRight,
  ArrowDownLeft,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useUI } from '@/context/UIContext';
import { useReceiptList } from '@/hooks/useReceipts';
import { useCurrentUser } from '@/hooks/useSession';
import { useWorkspaceInfo } from '@/hooks/useWorkspaceSettings';
import { useUpdateWorkspace } from '@/hooks/useWorkspaceSettings';
import styles from '@/styles/dashboard.module.css';
import dash from '@/components/dashboard/Dashboard.module.css';
import { formatDisplayDate } from '@/lib/dateUtils';
import { ReceiptRowList, statusTagClass, statusLabel, formatAmount } from '@/components/ReceiptRowList';
import { ShopName } from '@/components/ShopName';
import { SupplierCheckTag } from '@/components/SupplierCheck';
import ExchangeRateControl from '@/components/ExchangeRateControl';
import { SpendingChart } from '@/components/dashboard/SpendingChart';
import { change, expenseSeries, isoDay, periods, statsFor, type RangeDays } from '@/lib/dashboardStats';

const usd = (n: number) =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const khr = (n: number) => `${Math.round(n).toLocaleString()} ៛`;

const RANGES: { days: RangeDays; label: string }[] = [
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
  { days: 90, label: 'Last 90 days' },
];

/** "+12%" or "-5%" against the previous period of the same length; nothing if there's none. */
function Change({ pct }: { pct: number | null }) {
  if (pct === null) return null;
  const Icon = pct < 0 ? TrendingDown : TrendingUp;
  return (
    <span className={dash.statChange} title="Compared with the period before">
      <Icon size={11} aria-hidden />
      {pct > 0 ? '+' : ''}
      {pct}%
    </span>
  );
}

export default function DashboardHomePage() {
  const { currentUser } = useCurrentUser();
  const { workspaceSettings, exchangeRate, isBaseUsd } = useWorkspaceInfo();
  const receipts = useReceiptList();
  const { handleOpenEditReceipt, setSettingsNotice } = useUI();
  // Owner actions (approve, edit, change settings) are off in a locked workspace: view and export only.
  const isOwner = currentUser?.role === 'OWNER' && !currentUser?.workspaceLocked;
  const updateWorkspace = useUpdateWorkspace();
  const [range, setRange] = useState<RangeDays>(30);

  const baseCurrency = workspaceSettings.baseCurrency === 'USD' ? 'USD' : 'KHR';
  const money = (n: number) => (isBaseUsd ? usd(n) : khr(n));
  const moneyShort = (n: number) =>
    isBaseUsd
      ? `$${n.toLocaleString('en-US', { maximumFractionDigits: n >= 100 ? 0 : 2 })}`
      : `${Math.round(n).toLocaleString()} ៛`;

  // Totals use approved receipts only, in the base currency at the workspace rate.
  const today = isoDay(new Date());
  const { current, previous } = periods(range, today);
  const now = statsFor(receipts, current, baseCurrency, exchangeRate);
  const before = statsFor(receipts, previous, baseCurrency, exchangeRate);
  const series = expenseSeries(receipts, range, today, baseCurrency, exchangeRate);
  const pendingCount = receipts.filter((r) => r.status === 'PENDING').length;
  const rangeLabel = RANGES.find((r) => r.days === range)!.label.toLowerCase();

  // Owners only (the backend enforces it); a refused change goes back automatically.
  const setBaseCurrency = (currency: 'KHR' | 'USD') => {
    if (!isOwner || currency === workspaceSettings.baseCurrency) return;
    updateWorkspace.mutate({ baseCurrency: currency }, { onError: (err: Error) => setSettingsNotice(err.message, 'error') });
  };

  const emptyState = (
    <div className={styles.emptyState}>
      <div className={styles.emptyStateIcon}>
        <Receipt size={24} />
      </div>
      <div className={styles.emptyStateTitle}>No transactions yet</div>
      <div className={styles.emptyStateText}>Scan or upload a receipt to start tracking your expenses.</div>
      <Link href="/scan" className={`${styles.btnPrimary} ${styles.emptyStateAction}`}>
        <Camera size={15} /> Scan a receipt
      </Link>
    </div>
  );

  return (
    <div className={styles.homeContainer}>
      {/* Filters: the period on the left; currency and rate on the right */}
      <div className={dash.toolbar}>
        <div className={dash.segmented} role="group" aria-label="Period">
          {RANGES.map(({ days, label }) => (
            <button
              key={days}
              type="button"
              className={`${dash.segment} ${range === days ? dash.segmentActive : ''}`}
              aria-pressed={range === days}
              onClick={() => setRange(days)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className={dash.toolbarRight}>
          <div className={`${styles.currencyToggle} ${dash.currencyCompact}`} role="group" aria-label="Reporting currency">
            <button
              type="button"
              onClick={() => setBaseCurrency('KHR')}
              disabled={!isOwner}
              aria-pressed={baseCurrency === 'KHR'}
              title={isOwner ? undefined : 'Only workspace owners can change this'}
              className={`${styles.currencyToggleBtn} ${baseCurrency === 'KHR' ? styles.currencyToggleBtnActive : ''}`}
            >
              ៛ Riel
            </button>
            <button
              type="button"
              onClick={() => setBaseCurrency('USD')}
              disabled={!isOwner}
              aria-pressed={baseCurrency === 'USD'}
              title={isOwner ? undefined : 'Only workspace owners can change this'}
              className={`${styles.currencyToggleBtn} ${baseCurrency === 'USD' ? styles.currencyToggleBtnActive : ''}`}
            >
              $ Dollar
            </button>
          </div>
          {/* Rate: NBC live or the owner's own (saved straight away) */}
          <ExchangeRateControl canEdit={isOwner} onNotice={setSettingsNotice} />
        </div>
      </div>

      {/* Stat strip: the period's approved totals, and what's waiting */}
      <div className={dash.stats}>
        <div className={dash.stat}>
          <span className={`${dash.statIcon} ${dash.iconIncome}`}>
            <ArrowDownLeft size={17} aria-hidden />
          </span>
          <span className={dash.statLabel}>Income</span>
          <div className={dash.statValueRow}>
            <span className={dash.statValue}>{money(now.income)}</span>
            <Change pct={change(now.income, before.income)} />
          </div>
        </div>

        <div className={dash.stat}>
          <span className={`${dash.statIcon} ${dash.iconExpense}`}>
            <ArrowUpRight size={17} aria-hidden />
          </span>
          <span className={dash.statLabel}>Expenses</span>
          <div className={dash.statValueRow}>
            <span className={dash.statValue}>{money(now.expenses)}</span>
            <Change pct={change(now.expenses, before.expenses)} />
          </div>
        </div>

        <div className={dash.stat}>
          <span className={`${dash.statIcon} ${dash.iconApproved}`}>
            <CheckCircle2 size={17} aria-hidden />
          </span>
          <span className={dash.statLabel}>Approved receipts</span>
          <div className={dash.statValueRow}>
            <span className={dash.statValue}>{now.approved}</span>
            <Change pct={change(now.approved, before.approved)} />
          </div>
        </div>

        <div className={dash.stat}>
          <span className={`${dash.statIcon} ${dash.iconPending}`}>
            <Clock size={17} aria-hidden />
          </span>
          <span className={dash.statLabel}>Waiting for approval</span>
          <div className={dash.statValueRow}>
            <span className={dash.statValue}>{pendingCount}</span>
          </div>
          {pendingCount > 0 && (
            <span className={dash.statSub}>
              <Link href="/approvals">Review them →</Link>
            </span>
          )}
        </div>
      </div>

      {/* Spending over time */}
      <section className={dash.chartCard} aria-labelledby="spending-title">
        <div className={dash.chartHead}>
          <h2 id="spending-title" className={dash.chartTitle}>Expenses</h2>
          <div className={dash.chartTotal}>{money(now.expenses)}</div>
          <div className={dash.chartNote}>
            Approved, {rangeLabel}, {range === 90 ? 'per week' : 'per day'}
          </div>
        </div>
        <SpendingChart
          points={series}
          format={moneyShort}
          description={`Approved expenses ${range === 90 ? 'per week' : 'per day'}, ${rangeLabel}. Total ${money(now.expenses)}.`}
        />
      </section>

      {/* Transactions */}
      <div className={styles.dataCard}>
        <div className={styles.dataCardHead}>
          <h2 className={styles.dataCardTitle}>Receipts</h2>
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
                  const hasTin = Boolean(r.vendorTin?.trim());
                  return (
                    <tr key={r.id} className={styles.clickableRow} onClick={() => handleOpenEditReceipt(r)}>
                      <td className={styles.cellDate}>{formatDisplayDate(r.date)}</td>
                      <td>
                        <div className={styles.cellStrong}>
                          <ShopName name={r.payee} />
                        </div>
                        {r.receiptNo && <div className={styles.cellSub}>#{r.receiptNo}</div>}
                      </td>
                      <td>
                        <span className={`${styles.tag} ${isIncome ? styles.tagIncome : styles.tagExpense}`}>
                          {isIncome ? <ArrowDownLeft size={11} /> : <ArrowUpRight size={11} />}
                          {isIncome ? 'Income' : 'Expense'}
                        </span>
                      </td>
                      <td>
                        {hasTin ? (
                          r.supplierCheck ? (
                            // Checked through CamDX: the tax ID, and what GDT said about it.
                            <div className={dash.tinCell}>
                              <span className={styles.cellSub}>{r.vendorTin}</span>
                              <SupplierCheckTag check={r.supplierCheck} />
                            </div>
                          ) : (
                            <span className={styles.tinOk}>
                              <ShieldCheck size={13} /> {r.vendorTin}
                            </span>
                          )
                        ) : (
                          <span className={styles.tinNone}>Unregistered</span>
                        )}
                      </td>
                      <td>
                        <span className={`${styles.tag} ${styles.tagNeutral}`}>{r.expenseCode || 'General'}</span>
                      </td>
                      <td>
                        <span className={`${styles.tag} ${statusTagClass(r.status)}`}>{statusLabel(r.status)}</span>
                      </td>
                      <td className={`${styles.alignRight} ${styles.nowrap}`}>
                        <div className={isIncome ? styles.batchCardAmountIncome : styles.batchCardAmountExpense}>
                          {formatAmount(r)}
                        </div>
                        <div className={styles.cellSub}>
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
