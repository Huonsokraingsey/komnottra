'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Download, FileSpreadsheet, Receipt, TrendingDown, TrendingUp, BookOpen } from 'lucide-react';
import { useUI } from '@/context/UIContext';
import { useReceiptList } from '@/hooks/useReceipts';
import { useCurrentUser } from '@/hooks/useSession';
import { useWorkspaceInfo } from '@/hooks/useWorkspaceSettings';
import { TRANSLATIONS } from '@/types';
import { toIsoDate } from '@/lib/dateUtils';
import styles from '@/app/page.module.css';

const t = TRANSLATIONS.en;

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

const isApproved = (status: string) => status === 'APPROVED' || status === 'REIMBURSED';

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
  const approvedInMonth = monthReceipts.filter((r) => isApproved(r.status));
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
      selectedStatus === 'ALL' || (selectedStatus === 'APPROVED' ? isApproved(r.status) : r.status === selectedStatus);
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

  const cards: { kind: ReportKind; title: string; subtitle: string; icon: React.ReactNode; unit: string }[] = [
    { kind: 'sales_record', title: 'Sales record', subtitle: 'GDT format · income', icon: <TrendingUp size={18} />, unit: 'income receipt' },
    { kind: 'purchase_record', title: 'Purchase record', subtitle: 'GDT format · expenses', icon: <TrendingDown size={18} />, unit: 'expense receipt' },
    { kind: 'ledger', title: 'Ledger', subtitle: 'All receipts · internal', icon: <BookOpen size={18} />, unit: 'receipt' },
  ];

  return (
    <div>
      <div style={{ fontSize: '11px', fontWeight: 700, color: '#8C8075', letterSpacing: '0.08em', marginBottom: '4px' }}>
        MONTHLY REPORTS
      </div>
      <div className={styles.reportsHeader}>
        <h2 style={{ fontFamily: 'var(--font-primary)', fontSize: '28px', fontWeight: 800, letterSpacing: '-0.02em', color: '#1F1916', margin: 0 }}>
          {t.reports}
        </h2>
        <label className={styles.reportsMonthPicker}>
          <span>Month</span>
          <select className={styles.warmInput} value={month} onChange={(e) => setMonth(e.target.value)}>
            {monthOptions.map((m) => (
              <option key={m} value={m}>{monthLabel(m)}</option>
            ))}
          </select>
        </label>
      </div>

      {missingDetails.length > 0 && (
        <div className={styles.reportsWarning} role="status">
          <AlertTriangle size={18} />
          <div>
            <b>Your {missingDetails.join(' and ')} {missingDetails.length > 1 ? 'are' : 'is'} missing.</b>{' '}
            {missingDetails.length > 1 ? 'They appear' : 'It appears'} in the header of the GDT reports.{' '}
            {isOwner ? (
              <Link href="/settings" className={styles.reportsWarningLink}>Add in Settings</Link>
            ) : (
              <span>Ask the workspace owner to add {missingDetails.length > 1 ? 'them' : 'it'} in Settings.</span>
            )}
          </div>
        </div>
      )}

      <div className={styles.reportCards}>
        {cards.map((c) => {
          const n = counts[c.kind];
          return (
            <div key={c.kind} className={styles.reportCard}>
              <div className={styles.reportCardTop}>
                <div className={styles.reportCardIcon}>{c.icon}</div>
                <div>
                  <div className={styles.reportCardTitle}>{c.title}</div>
                  <div className={styles.reportCardSubtitle}>{c.subtitle}</div>
                </div>
              </div>
              <div className={n > 0 ? styles.reportCardCount : styles.reportCardCountEmpty}>
                {n > 0 ? `${n} approved ${c.unit}${n === 1 ? '' : 's'}` : `No approved ${c.unit}s this month`}
              </div>
              <button
                type="button"
                className={styles.reportCardBtn}
                onClick={() => handleDownload(c.kind)}
                disabled={!!downloading}
              >
                <Download size={15} />
                {downloading === c.kind ? 'Preparing…' : 'Download'}
              </button>
            </div>
          );
        })}
      </div>

      {downloadError && (
        <div className={styles.onboardingError} role="alert" style={{ marginBottom: '16px' }}>
          <AlertTriangle size={16} />
          <span>{downloadError}</span>
        </div>
      )}

      <p className={styles.reportsNote}>
        Reports include approved receipts dated in {monthLabel(month)}.
        {pendingInMonth > 0 && ` ${pendingInMonth} receipt${pendingInMonth === 1 ? ' is' : 's are'} still pending approval and won't be included.`}
      </p>

      <div style={{ display: 'flex', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
        <input
          type="text"
          placeholder="Search vendor, receipt #..."
          className={styles.warmInput}
          style={{ width: '240px', maxWidth: '100%' }}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        <select className={styles.warmInput} value={selectedStatus} onChange={(e) => setSelectedStatus(e.target.value)}>
          <option value="APPROVED">Approved only</option>
          <option value="ALL">All statuses</option>
          <option value="PENDING">Pending approval</option>
          <option value="REJECTED">Rejected</option>
        </select>
        <select className={styles.warmInput} value={selectedDept} onChange={(e) => setSelectedDept(e.target.value)}>
          <option value="ALL">All departments</option>
          {workspaceSettings.departments.map((dept) => (
            <option key={dept} value={dept}>{dept}</option>
          ))}
        </select>
        <select className={styles.warmInput} value={selectedCurrency} onChange={(e) => setSelectedCurrency(e.target.value as 'ALL' | 'KHR' | 'USD')}>
          <option value="ALL">All currencies</option>
          <option value="KHR">KHR only</option>
          <option value="USD">USD only</option>
        </select>
      </div>

      <div className={styles.reportsLayout}>
        <div className={styles.excelPreviewCard}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '18px' }}>
            <div style={{ width: '38px', height: '38px', borderRadius: '10px', background: '#DCFCE7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <FileSpreadsheet size={20} color="#15803D" />
            </div>
            <div>
              <div style={{ fontSize: '16px', fontWeight: 800, color: '#1F1916' }}>
                Receipts in {monthLabel(month)}
              </div>
              <div style={{ fontSize: '12px', color: '#8C8075', marginTop: '2px' }}>
                {filteredReceipts.length} shown · Main currency: <strong>{workspaceSettings.baseCurrency}</strong> (1 $ = {workspaceSettings.exchangeRate.toLocaleString()} riel)
              </div>
            </div>
          </div>

          <table className={styles.receiptsTable}>
            <thead>
              <tr>
                <th>Date</th>
                <th>Receipt #</th>
                <th>Payee / Vendor</th>
                <th>Type</th>
                <th>Description</th>
                <th>Category</th>
                <th style={{ textAlign: 'right' }}>Total Amount</th>
                <th style={{ textAlign: 'right' }}>{isBaseUsd ? 'USD Equiv' : 'KHR Equiv'}</th>
                <th style={{ textAlign: 'center' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredReceipts.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ padding: '48px 16px', textAlign: 'center', color: '#8C8075' }}>
                    <Receipt size={36} color="#A89F91" style={{ margin: '0 auto 10px auto', display: 'block' }} />
                    <div style={{ fontWeight: 700, fontSize: '14px', color: '#1F1916' }}>No receipts for this month</div>
                    <div style={{ fontSize: '12px', marginTop: '4px' }}>Pick another month or change the filters above.</div>
                  </td>
                </tr>
              ) : (
                filteredReceipts.map((r) => {
                  const equiv = isBaseUsd
                    ? (r.currency === 'USD' ? r.total : r.total / exchangeRate)
                    : (r.currency === 'KHR' ? r.total : r.total * exchangeRate);
                  const income = r.type === 'INCOME';

                  return (
                    <tr
                      key={r.id}
                      onClick={() => handleOpenEditReceipt(r)}
                      title="Click to inspect photo and edit details"
                      style={{ cursor: 'pointer' }}
                    >
                      <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{r.date}</td>
                      <td style={{ fontWeight: 700, color: '#6A5E55' }}>{r.receiptNo && r.receiptNo !== '—' ? r.receiptNo : '—'}</td>
                      <td style={{ fontWeight: 700, color: '#1F1916' }}>{r.payee}</td>
                      <td>
                        <span className={income ? styles.reportTypeIncome : styles.reportTypeExpense}>
                          {income ? 'Income' : 'Expense'}
                        </span>
                      </td>
                      <td style={{ color: '#5A514B', maxWidth: '300px' }}>{r.description || '—'}</td>
                      <td>
                        <span style={{ background: '#F5EFE6', color: '#7A222B', padding: '4px 10px', borderRadius: '12px', fontSize: '11px', fontWeight: 700 }}>
                          {r.expenseCode || 'General'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 800, whiteSpace: 'nowrap', color: r.currency === 'USD' ? '#0F766E' : '#7A222B' }}>
                        {r.currency === 'USD' ? `$${Number(r.total).toFixed(2)}` : `${Number(r.total).toLocaleString()} ៛`}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 800, whiteSpace: 'nowrap', color: '#1F1916' }}>
                        {isBaseUsd
                          ? `$${equiv.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                          : `${Math.round(equiv).toLocaleString()} ៛`}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span
                          className={`${styles.statusBadge} ${
                            r.status === 'APPROVED' ? styles.statusApproved : r.status === 'REIMBURSED' ? styles.statusProcessing : styles.statusNeedsCheck
                          }`}
                        >
                          {r.status}
                        </span>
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
