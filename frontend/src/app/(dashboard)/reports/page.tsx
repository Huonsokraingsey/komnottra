'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Calendar, Download, Receipt, TrendingDown, TrendingUp, BookOpen } from 'lucide-react';
import { useUI } from '@/context/UIContext';
import { useReceiptList } from '@/hooks/useReceipts';
import { useCurrentUser } from '@/hooks/useSession';
import { useWorkspaceInfo } from '@/hooks/useWorkspaceSettings';
import { toIsoDate, formatDisplayDate } from '@/lib/dateUtils';
import { ReceiptRowList, statusLabel } from '@/components/ReceiptRowList';
import { ShopName } from '@/components/ShopName';
import styles from '@/styles/dashboard.module.css';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** Current month in Cambodia (UTC+7) as YYYY-MM, matching the backend default. */
function currentMonthKey(): string {
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(key: string): string {
  const [y, m] = key.split('-');
  return `${MONTH_NAMES[Number(m) - 1]} ${y}`;
}

/** The last 12 months plus any older month that has receipts, newest first. */
function buildMonthOptions(receiptMonths: string[]): string[] {
  const set = new Set<string>(receiptMonths);
  const [cy, cm] = currentMonthKey().split('-').map(Number);
  for (let i = 0; i < 12; i++) {
    const d = new Date(Date.UTC(cy, cm - 1 - i, 1));
    set.add(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return Array.from(set).sort().reverse();
}

type ReportKind = 'sales_record' | 'purchase_record' | 'ledger';

export default function ReportsPage() {
  const { currentUser } = useCurrentUser();
  const { workspaceSettings, isBaseUsd, exchangeRate } = useWorkspaceInfo();
  const receipts = useReceiptList();
  const { handleOpenEditReceipt } = useUI();

  const isOwner = currentUser?.role === 'OWNER';

  const [month, setMonth] = useState<string>(currentMonthKey());
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedDept, setSelectedDept] = useState<string>('ALL');
  const [selectedCurrency, setSelectedCurrency] = useState<'ALL' | 'KHR' | 'USD'>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('APPROVED');
  const [downloading, setDownloading] = useState<ReportKind | ''>('');
  const [downloadError, setDownloadError] = useState<string>('');

  // Each receipt's month (YYYY-MM) from its printed date; dates come in mixed formats.
  const monthOf = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of receipts) map.set(r.id, toIsoDate(r.date).slice(0, 7));
    return map;
  }, [receipts]);

  const monthOptions = useMemo(
    () => buildMonthOptions(Array.from(monthOf.values()).filter((m) => /^\d{4}-\d{2}$/.test(m))),
    [monthOf]
  );

  const monthReceipts = receipts.filter((r) => monthOf.get(r.id) === month);
  const approvedInMonth = monthReceipts.filter((r) => r.status === 'APPROVED');
  const counts = {
    sales_record: approvedInMonth.filter((r) => r.type === 'INCOME').length,
    purchase_record: approvedInMonth.filter((r) => r.type !== 'INCOME').length,
    ledger: approvedInMonth.length,
  };
  const pendingInMonth = monthReceipts.filter((r) => r.status === 'PENDING').length;

  const missingDetails = [
    !workspaceSettings.companyTin?.trim() && 'Tax ID (TIN)',
    !workspaceSettings.companyAddress?.trim() && 'company address',
  ].filter(Boolean) as string[];

  const filteredReceipts = monthReceipts.filter((r) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      r.payee.toLowerCase().includes(q) ||
      (r.receiptNo && r.receiptNo.toLowerCase().includes(q)) ||
      (r.description && r.description.toLowerCase().includes(q));
    const matchesDept = selectedDept === 'ALL' || r.department === selectedDept;
    const matchesStatus =
      selectedStatus === 'ALL' || (selectedStatus === 'APPROVED' ? r.status === 'APPROVED' : r.status === selectedStatus);
    const matchesCurr = selectedCurrency === 'ALL' || r.currency === selectedCurrency;
    return matchesSearch && matchesDept && matchesStatus && matchesCurr;
  });

  const handleDownload = async (kind: ReportKind) => {
    setDownloading(kind);
    setDownloadError('');
    try {
      const res = await fetch(`/api/export?template=${kind}&month=${month}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setDownloadError(data.error || 'Could not create the file. Please try again.');
        return;
      }
      const blob = await res.blob();
      const disposition = res.headers.get('content-disposition') || '';
      const match = disposition.match(/filename="?([^";]+)"?/);
      const filename = match ? match[1] : `Komnottra_${kind}_${month}.xlsx`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setDownloadError('Could not reach the server. Please check your connection and try again.');
    } finally {
      setDownloading('');
    }
  };

  const cards: {
    kind: ReportKind;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    iconClass: string;
    unit: string;
  }[] = [
    { kind: 'sales_record', title: 'Sales Record', subtitle: 'GDT format · income', icon: <TrendingUp size={18} />, iconClass: styles.sectionIconTeal, unit: 'income receipt' },
    { kind: 'purchase_record', title: 'Purchase Record', subtitle: 'GDT format · expenses', icon: <TrendingDown size={18} />, iconClass: '', unit: 'expense receipt' },
    { kind: 'ledger', title: 'Expense Ledger', subtitle: 'All receipts · internal', icon: <BookOpen size={18} />, iconClass: styles.sectionIconGold, unit: 'receipt' },
  ];

  const statusTag = (status: string) =>
    status === 'APPROVED' ? styles.tagApproved : status === 'REJECTED' ? styles.tagRejected : styles.tagPending;

  return (
    <div className={`${styles.pageStack} ${styles.pageStackWide}`}>
      {/* Header */}
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Export Center &amp; Tax Books</h1>
          <p className={styles.pageSubtitle}>
            Download GDT tax books and audit-ready Excel ledgers for any month.
          </p>
        </div>
        <div className={styles.headerControls}>
          <label className={styles.pillControl}>
            <Calendar size={15} aria-hidden="true" />
            <select aria-label="Month" value={month} onChange={(e) => setMonth(e.target.value)}>
              {monthOptions.map((m) => (
                <option key={m} value={m}>{monthLabel(m)}</option>
              ))}
            </select>
          </label>
          <div className={styles.infoPill}>1$ = {workspaceSettings.exchangeRate.toLocaleString()} ៛</div>
        </div>
      </div>

      {missingDetails.length > 0 && (
        <div className={styles.warnBanner} role="status">
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <b>Your {missingDetails.join(' and ')} {missingDetails.length > 1 ? 'are' : 'is'} missing.</b>{' '}
            {missingDetails.length > 1 ? 'They appear' : 'It appears'} in the header of the GDT reports.{' '}
            {isOwner ? (
              <Link href="/settings">Add in Settings</Link>
            ) : (
              <span>Ask the workspace owner to add {missingDetails.length > 1 ? 'them' : 'it'} in Settings.</span>
            )}
          </div>
        </div>
      )}

      {/* Download cards */}
      <div className={styles.reportGrid}>
        {cards.map((c) => {
          const n = counts[c.kind];
          return (
            <div key={c.kind} className={styles.reportCardDemo}>
              <div className={styles.sectionHeadMain}>
                <div className={`${styles.sectionIcon} ${c.iconClass}`}>{c.icon}</div>
                <div>
                  <h2 className={styles.sectionTitle} style={{ fontSize: '16px' }}>{c.title}</h2>
                  <div className={styles.sectionDesc}>{c.subtitle}</div>
                </div>
              </div>
              <div className={n > 0 ? styles.reportCount : styles.reportCountEmpty}>
                {n > 0 ? `${n} approved ${c.unit}${n === 1 ? '' : 's'}` : `No approved ${c.unit}s this month`}
              </div>
              <button
                type="button"
                className={`${styles.btnPrimary} ${styles.btnBlock}`}
                onClick={() => handleDownload(c.kind)}
                disabled={!!downloading}
              >
                <Download size={15} />
                {downloading === c.kind ? 'Preparing…' : 'Download .xlsx'}
              </button>
            </div>
          );
        })}
      </div>

      {downloadError && (
        <div className={styles.errorBanner} role="alert">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{downloadError}</span>
        </div>
      )}

      <p className={styles.footNote}>
        Reports include approved receipts dated in {monthLabel(month)}.
        {pendingInMonth > 0 && ` ${pendingInMonth} receipt${pendingInMonth === 1 ? ' is' : 's are'} still pending approval and won't be included.`}
      </p>

      {/* Receipts in the month */}
      <div className={styles.dataCard}>
        <div className={styles.dataCardHead}>
          <h2 className={styles.dataCardTitle}>Receipts in {monthLabel(month)}</h2>
          <div className={styles.dataCardSub}>
            {filteredReceipts.length} shown · Main currency: <strong>{workspaceSettings.baseCurrency}</strong> · Tap a receipt to inspect it
          </div>
          <div className={styles.filterRow} style={{ marginTop: '14px' }}>
            <input
              type="text"
              placeholder="Search vendor, receipt #..."
              aria-label="Search receipts"
              className={`${styles.formInput} ${styles.filterSearch}`}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <select className={styles.formInput} aria-label="Status" value={selectedStatus} onChange={(e) => setSelectedStatus(e.target.value)}>
              <option value="APPROVED">Approved only</option>
              <option value="ALL">All statuses</option>
              <option value="PENDING">Pending approval</option>
              <option value="REJECTED">Rejected</option>
            </select>
            <select className={styles.formInput} aria-label="Department" value={selectedDept} onChange={(e) => setSelectedDept(e.target.value)}>
              <option value="ALL">All departments</option>
              {workspaceSettings.departments.map((dept) => (
                <option key={dept} value={dept}>{dept}</option>
              ))}
            </select>
            <select
              className={styles.formInput}
              aria-label="Currency"
              value={selectedCurrency}
              onChange={(e) => setSelectedCurrency(e.target.value as 'ALL' | 'KHR' | 'USD')}
            >
              <option value="ALL">All currencies</option>
              <option value="KHR">KHR only</option>
              <option value="USD">USD only</option>
            </select>
          </div>
        </div>

        <ReceiptRowList
          receipts={filteredReceipts}
          onOpen={handleOpenEditReceipt}
          empty={
            <div className={styles.emptyState}>
              <div className={styles.emptyStateIcon}>
                <Receipt size={24} />
              </div>
              <div className={styles.emptyStateTitle}>No receipts for this month</div>
              <div className={styles.emptyStateText}>Pick another month or change the filters above.</div>
            </div>
          }
        />

        <div className={`${styles.dataTableScroll} ${styles.desktopOnly}`}>
          <table className={styles.dataTable}>
            <thead>
              <tr>
                <th>Date</th>
                <th>Vendor / Payee</th>
                <th>Type</th>
                <th>Description</th>
                <th>Category</th>
                <th>Status</th>
                <th className={styles.alignRight}>Amount</th>
                <th className={styles.alignRight}>{isBaseUsd ? 'USD Equiv' : 'KHR Equiv'}</th>
              </tr>
            </thead>
            <tbody>
              {filteredReceipts.length === 0 ? (
                <tr>
                  <td colSpan={8} className={styles.emptyState}>
                    <div className={styles.emptyStateIcon}>
                      <Receipt size={24} />
                    </div>
                    <div className={styles.emptyStateTitle}>No receipts for this month</div>
                    <div className={styles.emptyStateText}>Pick another month or change the filters above.</div>
                  </td>
                </tr>
              ) : (
                filteredReceipts.map((r) => {
                  const equiv = isBaseUsd
                    ? (r.currency === 'USD' ? r.total : r.total / exchangeRate)
                    : (r.currency === 'KHR' ? r.total : r.total * exchangeRate);
                  const income = r.type === 'INCOME';

                  return (
                    <tr key={r.id} className={styles.clickableRow} onClick={() => handleOpenEditReceipt(r)} title="Click to inspect photo and edit details">
                      <td style={{ whiteSpace: 'nowrap', color: 'var(--text-2)' }}>{formatDisplayDate(r.date)}</td>
                      <td>
                        <div style={{ fontWeight: 700 }}>
                          <ShopName name={r.payee} />
                        </div>
                        {r.receiptNo && (
                          <div style={{ fontSize: '11px', color: 'var(--text-3)' }}>#{r.receiptNo}</div>
                        )}
                      </td>
                      <td>
                        <span className={`${styles.tag} ${income ? styles.tagIncome : styles.tagExpense}`}>
                          {income ? 'Income' : 'Expense'}
                        </span>
                      </td>
                      <td style={{ color: 'var(--text-2)', maxWidth: '280px' }}>{r.description}</td>
                      <td>
                        <span className={`${styles.tag} ${styles.tagNeutral}`}>{r.expenseCode || 'General'}</span>
                      </td>
                      <td>
                        <span className={`${styles.tag} ${statusTag(r.status)}`}>{statusLabel(r.status)}</span>
                      </td>
                      <td className={styles.alignRight} style={{ fontWeight: 800, whiteSpace: 'nowrap', color: income ? 'var(--teal)' : 'var(--ink)' }}>
                        {r.currency === 'USD' ? `$${Number(r.total).toFixed(2)}` : `${Number(r.total).toLocaleString()} ៛`}
                      </td>
                      <td className={styles.alignRight} style={{ fontWeight: 700, whiteSpace: 'nowrap', color: 'var(--text-2)' }}>
                        {isBaseUsd
                          ? `$${equiv.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                          : `${Math.round(equiv).toLocaleString()} ៛`}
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
