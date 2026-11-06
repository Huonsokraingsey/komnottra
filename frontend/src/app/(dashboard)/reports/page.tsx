'use client';

import React, { useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  Receipt,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import styles from '@/app/page.module.css';

export default function ReportsPage() {
  const {
    currentUser,
    workspaceSettings,
    receipts,
    isBaseUsd,
    exchangeRate,
    handleOpenEditReceipt,
    t,
  } = useWorkspace();

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedDept, setSelectedDept] = useState<string>('ALL');
  const [selectedCurrency, setSelectedCurrency] = useState<'ALL' | 'KHR' | 'USD'>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('APPROVED');

  const filteredReceipts = receipts.filter((r) => {
    const matchesSearch =
      r.payee.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (r.receiptNo && r.receiptNo.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (r.description && r.description.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesDept = selectedDept === 'ALL' || r.department === selectedDept;
    const matchesStatus = selectedStatus === 'ALL' || r.status === selectedStatus;
    const matchesCurr = selectedCurrency === 'ALL' || r.currency === selectedCurrency;
    return matchesSearch && matchesDept && matchesStatus && matchesCurr;
  });

  const handleExportExcel = () => {
    window.location.href = `/api/export?status=${selectedStatus}`;
  };

  return (
    <div>
      <div style={{ fontSize: '11px', fontWeight: 700, color: '#8C8075', letterSpacing: '0.08em', marginBottom: '4px' }}>
        MONTHLY EXPENSE REPORT
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px' }}>
        <h2 style={{ fontFamily: 'var(--font-primary)', fontSize: '28px', fontWeight: 800, letterSpacing: '-0.02em', color: '#1F1916' }}>
          {t.reports}
        </h2>
        <button
          className={styles.btnScanGold}
          style={{ width: 'auto', margin: 0, padding: '10px 18px' }}
          onClick={handleExportExcel}
        >
          <Download size={15} /> {t.exportExcel}
        </button>
      </div>

      <div style={{ display: 'flex', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
        <input
          type="text"
          placeholder="Search vendor, receipt #..."
          className={styles.warmInput}
          style={{ width: '240px' }}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        <select className={styles.warmInput} value={selectedStatus} onChange={(e) => setSelectedStatus(e.target.value)}>
          <option value="APPROVED">Approved Expenses Only</option>
          <option value="ALL">All Statuses</option>
          <option value="PENDING">Pending Approval</option>
          <option value="REJECTED">Rejected</option>
        </select>
        <select className={styles.warmInput} value={selectedDept} onChange={(e) => setSelectedDept(e.target.value)}>
          <option value="ALL">All Departments</option>
          {workspaceSettings.departments.map((dept) => (
            <option key={dept} value={dept}>{dept}</option>
          ))}
        </select>
        <select className={styles.warmInput} value={selectedCurrency} onChange={(e) => setSelectedCurrency(e.target.value as any)}>
          <option value="ALL">All Currencies</option>
          <option value="KHR">KHR Only</option>
          <option value="USD">USD Only</option>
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
                {currentUser?.workspaceName ? currentUser.workspaceName.replace(/\s+/g, '_') : 'Workspace'}_Expense_Ledger.xlsx
              </div>
              <div style={{ fontSize: '12px', color: '#8C8075', marginTop: '2px' }}>
                {filteredReceipts.length} transactions recorded · Master Currency: <strong>{workspaceSettings.baseCurrency}</strong> (1 $ = {workspaceSettings.exchangeRate.toLocaleString()} ៛)
              </div>
            </div>
          </div>

          <table className={styles.receiptsTable}>
            <thead>
              <tr>
                <th>Date</th>
                <th>Receipt #</th>
                <th>Payee / Vendor</th>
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
                  <td colSpan={8} style={{ padding: '48px 16px', textAlign: 'center', color: '#8C8075' }}>
                    <Receipt size={36} color="#A89F91" style={{ margin: '0 auto 10px auto', display: 'block' }} />
                    <div style={{ fontWeight: 700, fontSize: '14px', color: '#1F1916' }}>No receipts found matching your filters</div>
                    <div style={{ fontSize: '12px', marginTop: '4px' }}>Scan receipts or adjust your search filter above.</div>
                  </td>
                </tr>
              ) : (
                filteredReceipts.map((r) => {
                  const equiv = isBaseUsd
                    ? (r.currency === 'USD' ? r.total : r.total / exchangeRate)
                    : (r.currency === 'KHR' ? r.total : r.total * exchangeRate);

                  return (
                    <tr
                      key={r.id}
                      onClick={() => handleOpenEditReceipt(r)}
                      title="Click to inspect photo and edit details"
                      style={{ cursor: 'pointer' }}
                    >
                      <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{r.date}</td>
                      <td style={{ fontWeight: 700, color: '#6A5E55' }}>{r.receiptNo || '—'}</td>
                      <td style={{ fontWeight: 700, color: '#1F1916' }}>{r.payee}</td>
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

