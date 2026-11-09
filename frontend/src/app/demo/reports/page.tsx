'use client';

import React, { useState, useMemo } from 'react';
import {
  FileSpreadsheet,
  Download,
  CheckCircle,
  AlertCircle,
  RefreshCw,
  Sparkles,
  ShieldCheck,
  Calendar,
  Layers,
  FileCheck,
  Trash2,
} from 'lucide-react';
import { useDemo } from '@/context/DemoContext';
import { toIsoDate } from '@/lib/dateUtils';

export default function DemoExportPage() {
  const { receipts, resetDemoData, exchangeRate, baseCurrency, totalSpendKhr, totalSpendUsd } = useDemo();

  const [selectedMonthIso, setSelectedMonthIso] = useState<string>('');
  const [isExportingSales, setIsExportingSales] = useState<boolean>(false);
  const [isExportingPurchase, setIsExportingPurchase] = useState<boolean>(false);
  const [isExportingLedger, setIsExportingLedger] = useState<boolean>(false);
  const [downloadNotice, setDownloadNotice] = useState<string>('');

  // Extract ONLY months that actually contain receipts in the company's ledger
  const recordedMonths = useMemo(() => {
    const map = new Map<string, { iso: string; label: string; gdtHeader: string; count: number }>();

    receipts.forEach((r) => {
      const rIso = toIsoDate(r.date)?.slice(0, 7);
      if (rIso && rIso.length === 7) {
        const [yStr, mStr] = rIso.split('-');
        const y = parseInt(yStr, 10);
        const m = parseInt(mStr, 10);
        if (!isNaN(y) && !isNaN(m)) {
          if (!map.has(rIso)) {
            const d = new Date(y, m - 1, 1);
            const monthName = d.toLocaleString('en-US', { month: 'long' });
            map.set(rIso, {
              iso: rIso,
              label: `${monthName} ${y}`,
              gdtHeader: `${monthName}-${y}`,
              count: 0,
            });
          }
          map.get(rIso)!.count += 1;
        }
      }
    });

    // Sort descending by ISO (most recent month first)
    return Array.from(map.values()).sort((a, b) => b.iso.localeCompare(a.iso));
  }, [receipts]);

  // When recorded months change, automatically set selectedMonthIso:
  // - If only 1 month, select that month
  // - If multiple months, default to the latest recorded month
  // - If 0 months, empty string
  React.useEffect(() => {
    if (recordedMonths.length === 1) {
      setSelectedMonthIso(recordedMonths[0].iso);
    } else if (recordedMonths.length > 1) {
      if (!recordedMonths.some((m) => m.iso === selectedMonthIso) && selectedMonthIso !== 'ALL') {
        setSelectedMonthIso(recordedMonths[0].iso);
      }
    } else {
      setSelectedMonthIso('');
    }
  }, [recordedMonths, selectedMonthIso]);

  // Active month info for headers and filenames
  const activeMonthInfo = useMemo(() => {
    if (recordedMonths.length === 0) {
      const now = new Date();
      const monthName = now.toLocaleString('en-US', { month: 'long' });
      return {
        label: `${monthName} ${now.getFullYear()}`,
        gdtHeader: `${monthName}-${now.getFullYear()}`,
      };
    }
    if (selectedMonthIso === 'ALL') {
      return {
        label: 'All Recorded Months',
        gdtHeader: `All-${new Date().getFullYear()}`,
      };
    }
    const found = recordedMonths.find((m) => m.iso === selectedMonthIso);
    if (found) return found;

    return recordedMonths[0];
  }, [selectedMonthIso, recordedMonths]);

  // Filter receipts by active month
  const monthFilteredReceipts = useMemo(() => {
    if (recordedMonths.length === 0) return [];
    if (selectedMonthIso === 'ALL') return receipts;
    return receipts.filter((r) => {
      const rIso = toIsoDate(r.date)?.slice(0, 7);
      return rIso === selectedMonthIso;
    });
  }, [receipts, selectedMonthIso, recordedMonths]);

  // Extract income items for this period
  const incomeReceipts = monthFilteredReceipts.filter(
    (r) => r.type === 'INCOME' || r.project === 'Income'
  );

  // Extract expense items for this period
  const expenseReceipts = monthFilteredReceipts.filter(
    (r) => r.type !== 'INCOME' && r.project !== 'Income'
  );

  // Calculate Income Totals
  const incomeTotalUsd = incomeReceipts.reduce((sum, r) => {
    const val = r.total || 0;
    return sum + (r.currency === 'USD' ? val : val / exchangeRate);
  }, 0);

  const incomeTotalKhr = incomeReceipts.reduce((sum, r) => {
    const val = r.total || 0;
    return sum + (r.currency === 'KHR' ? val : val * exchangeRate);
  }, 0);

  // Calculate Expense Totals
  const expenseTotalUsd = expenseReceipts.reduce((sum, r) => {
    const val = r.total || 0;
    return sum + (r.currency === 'USD' ? val : val / exchangeRate);
  }, 0);

  const expenseTotalKhr = expenseReceipts.reduce((sum, r) => {
    const val = r.total || 0;
    return sum + (r.currency === 'KHR' ? val : val * exchangeRate);
  }, 0);

  // 1. Export GDT Monthly Sales Record (Image 1 replica in A4 Landscape)
  const handleExportSalesRecord = async () => {
    setIsExportingSales(true);
    setDownloadNotice('');

    try {
      const payload = {
        template: 'sales_record',
        company_name: 'Komnottra Demo Co., Ltd.',
        tin: 'K007- 9017XX869',
        address: '#9X ផ្លូវ 24X សង្កាត់ ចតុមុខ ខណ្ឌដូនពេញ រាជធានីភ្នំពេញ',
        month_year: activeMonthInfo.gdtHeader,
        exchange_rate: exchangeRate || 4015.0,
        receipts: incomeReceipts,
      };

      const res = await fetch('/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        throw new Error('Failed to generate Sales Record file');
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `GDT_Monthly_Sale_Record_${activeMonthInfo.gdtHeader}_Landscape.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);

      setDownloadNotice(`Successfully downloaded GDT Sale Record for ${activeMonthInfo.label}!`);
      setTimeout(() => setDownloadNotice(''), 6000);
    } catch (err: any) {
      console.error('Export error:', err);
      alert('Could not generate GDT Sale Record file: ' + err.message);
    } finally {
      setIsExportingSales(false);
    }
  };

  // 2. Export GDT Monthly Purchase Record (Image 2 replica in A4 Landscape)
  const handleExportPurchaseRecord = async () => {
    setIsExportingPurchase(true);
    setDownloadNotice('');

    try {
      const payload = {
        template: 'purchase_record',
        company_name: 'Komnottra Demo Co., Ltd.',
        tin: 'K007- 9017XX869',
        address: '#9X ផ្លូវ 24X សង្កាត់ ចតុមុខ ខណ្ឌដូនពេញ រាជធានីភ្នំពេញ',
        month_year: activeMonthInfo.gdtHeader,
        exchange_rate: exchangeRate || 4092.0,
        salary_exchange_rate: 4100.0,
        receipts: expenseReceipts,
      };

      const res = await fetch('/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        throw new Error('Failed to generate Purchase Record file');
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `GDT_Monthly_Purchase_Record_${activeMonthInfo.gdtHeader}_Landscape.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);

      setDownloadNotice(`Successfully downloaded GDT Purchase Record for ${activeMonthInfo.label}!`);
      setTimeout(() => setDownloadNotice(''), 6000);
    } catch (err: any) {
      console.error('Export purchase error:', err);
      alert('Could not generate GDT Purchase Record file: ' + err.message);
    } finally {
      setIsExportingPurchase(false);
    }
  };

  // 3. Export Master Monthly Expense Ledger
  const handleExportMasterLedger = async () => {
    setIsExportingLedger(true);
    setDownloadNotice('');

    try {
      const res = await fetch('/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(monthFilteredReceipts),
      });

      if (!res.ok) {
        throw new Error('Failed to generate Master Ledger file');
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Komnottra_Monthly_Expense_Ledger_${activeMonthInfo.gdtHeader}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);

      setDownloadNotice(`Successfully downloaded Master Monthly Ledger for ${activeMonthInfo.label}!`);
      setTimeout(() => setDownloadNotice(''), 6000);
    } catch (err: any) {
      console.error('Export ledger error:', err);
      alert('Could not generate ledger file: ' + err.message);
    } finally {
      setIsExportingLedger(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Top Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 800, margin: '0 0 6px 0', color: '#1F1916' }}>
            Export Center &amp; Tax Books
          </h1>
          <p style={{ margin: 0, color: '#6B5E55', fontSize: '14px' }}>
            Generate Cambodian GDT-compliant tax books and audit-ready spreadsheets in landscape A4.
          </p>
        </div>

        {/* Month Selector & Exchange Rate Pill & Clear Stored Data */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {receipts.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm('Clear all stored receipts from the demo? This will reset all counts to 0.')) {
                  resetDemoData();
                  setDownloadNotice('All stored records cleared. Ready for your live data.');
                  setTimeout(() => setDownloadNotice(''), 4000);
                }
              }}
              style={{
                background: '#FEF2F2',
                border: '1px solid #FECACA',
                color: '#DC2626',
                borderRadius: '10px',
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                transition: 'all 0.15s ease',
              }}
              title="Clear all stored receipts"
            >
              <Trash2 size={14} /> Clear Stored Records ({receipts.length})
            </button>
          )}

          {/* Show month selector ONLY when the company actually has recorded receipts! */}
          {recordedMonths.length > 0 && (
            <div
              style={{
                background: '#FFFFFF',
                border: '1px solid #D1C7BD',
                borderRadius: '10px',
                padding: '6px 12px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <Calendar size={15} color="#7A222B" />
              {recordedMonths.length === 1 ? (
                <span style={{ fontWeight: 700, fontSize: '13px', color: '#1F1916' }}>
                  {recordedMonths[0].label}
                </span>
              ) : (
                <select
                  value={selectedMonthIso}
                  onChange={(e) => setSelectedMonthIso(e.target.value)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    fontWeight: 700,
                    fontSize: '13px',
                    color: '#1F1916',
                    cursor: 'pointer',
                    outline: 'none',
                  }}
                >
                  <option value="ALL">All Recorded Months ({receipts.length})</option>
                  {recordedMonths.map((m) => (
                    <option key={m.iso} value={m.iso}>
                      {m.label} ({m.count})
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div
            style={{
              background: '#F8F5EE',
              border: '1px solid #E2D9CD',
              borderRadius: '10px',
              padding: '6px 12px',
              fontSize: '12px',
              fontWeight: 700,
              color: '#7A222B',
            }}
          >
            1$ = {exchangeRate.toLocaleString()} ៛
          </div>
        </div>
      </div>

      {/* Success Notification Banner */}
      {downloadNotice && (
        <div
          style={{
            background: '#DCFCE7',
            border: '1px solid #BBF7D0',
            color: '#166534',
            padding: '12px 18px',
            borderRadius: '10px',
            fontSize: '13px',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <CheckCircle size={16} />
          <span>{downloadNotice}</span>
        </div>
      )}

      {/* 1. Master Monthly Expense Ledger */}
      <div
        style={{
          background: '#FFFFFF',
          borderRadius: '16px',
          border: '1px solid #EFE8DE',
          padding: '24px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '14px' }}>
          <div>
            <h2 style={{ fontSize: '20px', fontWeight: 700, color: '#1F1916', margin: 0, fontFamily: "'Plus Jakarta Sans', 'Kantumruy Pro', sans-serif", lineHeight: 1.3 }}>
              Master Monthly Expense Ledger (.xlsx)
            </h2>
          </div>

          <button
            type="button"
            onClick={handleExportMasterLedger}
            disabled={isExportingLedger}
            style={{
              background: '#7A222B',
              color: '#FFFFFF',
              border: 'none',
              padding: '12px 22px',
              borderRadius: '10px',
              fontSize: '14px',
              fontWeight: 800,
              cursor: isExportingLedger ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: '0 4px 12px rgba(122, 34, 43, 0.25)',
              transition: 'all 0.15s ease',
            }}
          >
            {isExportingLedger ? (
              <>
                <RefreshCw size={16} style={{ animation: 'spin 1s linear infinite' }} />
                <span>Generating Ledger...</span>
              </>
            ) : (
              <>
                <Download size={16} />
                <span>Download Master Ledger (.xlsx)</span>
              </>
            )}
          </button>
        </div>

        <div
          style={{
            background: '#F8F5EE',
            borderRadius: '12px',
            border: '1px solid #EFE8DE',
            padding: '14px 18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap' }}>
            <div>
              <span style={{ fontSize: '11px', color: '#8C8075', fontWeight: 600 }}>MONTHLY TRANSACTIONS</span>
              <div style={{ fontSize: '16px', fontWeight: 800, color: '#1F1916', marginTop: '2px' }}>
                {monthFilteredReceipts.length} {monthFilteredReceipts.length === 1 ? 'Record' : 'Records'}
              </div>
            </div>
            <div style={{ borderLeft: '1px solid #D1C7BD', paddingLeft: '16px' }}>
              <span style={{ fontSize: '11px', color: '#8C8075', fontWeight: 600 }}>EXPENSE SPEND ({baseCurrency})</span>
              <div style={{ fontSize: '16px', fontWeight: 800, color: '#7A222B', marginTop: '2px' }}>
                {baseCurrency === 'USD' ? `$${expenseTotalUsd.toFixed(2)}` : `${Math.round(expenseTotalKhr).toLocaleString()} ៛`}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. GDT Monthly Sales Record (Sale Record) */}
      <div
        style={{
          background: '#FFFFFF',
          borderRadius: '16px',
          border: '1px solid #EFE8DE',
          padding: '24px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '14px' }}>
          <div>
            <h2
              style={{
                fontSize: '20px',
                fontWeight: 700,
                color: '#1F1916',
                margin: 0,
                lineHeight: 1.35,
              }}
            >
              <span style={{ fontFamily: "'Kantumruy Pro', sans-serif", fontWeight: 700 }}>
                សៀវភៅកត់ត្រាការលក់
              </span>{' '}
              <span style={{ fontFamily: "'Plus Jakarta Sans', sans-serif", fontWeight: 700, fontSize: '18px', color: '#4B3F35' }}>
                (SALE RECORD)
              </span>
            </h2>
          </div>

          {/* Quick Download Button */}
          <button
            type="button"
            onClick={handleExportSalesRecord}
            disabled={isExportingSales}
            style={{
              background: '#15803D',
              color: '#FFFFFF',
              border: 'none',
              padding: '12px 22px',
              borderRadius: '10px',
              fontSize: '14px',
              fontWeight: 800,
              cursor: isExportingSales ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: '0 4px 12px rgba(21, 128, 61, 0.25)',
              transition: 'all 0.15s ease',
            }}
          >
            {isExportingSales ? (
              <>
                <RefreshCw size={16} style={{ animation: 'spin 1s linear infinite' }} />
                <span>Generating A4 Landscape...</span>
              </>
            ) : (
              <>
                <Download size={16} />
                <span>Download GDT Sales Record (.xlsx)</span>
              </>
            )}
          </button>
        </div>

        {/* Live Monthly Stats & Action Bar */}
        <div
          style={{
            background: '#F8F5EE',
            borderRadius: '12px',
            border: '1px solid #EFE8DE',
            padding: '14px 18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap' }}>
            <div>
              <span style={{ fontSize: '11px', color: '#8C8075', fontWeight: 600 }}>MONTHLY SALES LOGGED</span>
              <div style={{ fontSize: '16px', fontWeight: 800, color: '#1F1916', marginTop: '2px' }}>
                {incomeReceipts.length} Invoices
              </div>
            </div>
            <div style={{ borderLeft: '1px solid #D1C7BD', paddingLeft: '16px' }}>
              <span style={{ fontSize: '11px', color: '#8C8075', fontWeight: 600 }}>TOTAL SALES (USD)</span>
              <div style={{ fontSize: '16px', fontWeight: 800, color: '#0F766E', marginTop: '2px' }}>
                ${incomeTotalUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>
            <div style={{ borderLeft: '1px solid #D1C7BD', paddingLeft: '16px' }}>
              <span style={{ fontSize: '11px', color: '#8C8075', fontWeight: 600 }}>TOTAL IN KHR (AT RATE {exchangeRate})</span>
              <div style={{ fontSize: '16px', fontWeight: 800, color: '#7A222B', marginTop: '2px' }}>
                {Math.round(incomeTotalKhr).toLocaleString()} ៛
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Template 3: GDT Monthly Purchase Record (Image 2) */}
      <div
        style={{
          background: '#FFFFFF',
          borderRadius: '16px',
          border: '1px solid #EFE8DE',
          padding: '24px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '14px' }}>
          <div>
            <h2
              style={{
                fontSize: '20px',
                fontWeight: 700,
                color: '#1F1916',
                margin: 0,
                lineHeight: 1.35,
              }}
            >
              <span style={{ fontFamily: "'Kantumruy Pro', sans-serif", fontWeight: 700 }}>
                សៀវភៅកត់ត្រាការទិញ
              </span>{' '}
              <span style={{ fontFamily: "'Plus Jakarta Sans', sans-serif", fontWeight: 700, fontSize: '18px', color: '#4B3F35' }}>
                (PURCHASE RECORD)
              </span>
            </h2>
          </div>

          <button
            type="button"
            onClick={handleExportPurchaseRecord}
            disabled={isExportingPurchase}
            style={{
              background: '#0F766E',
              color: '#FFFFFF',
              border: 'none',
              padding: '12px 22px',
              borderRadius: '10px',
              fontSize: '14px',
              fontWeight: 800,
              cursor: isExportingPurchase ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: '0 4px 12px rgba(15, 118, 110, 0.25)',
              transition: 'all 0.15s ease',
            }}
          >
            {isExportingPurchase ? (
              <>
                <RefreshCw size={16} style={{ animation: 'spin 1s linear infinite' }} />
                <span>Generating Purchase Record...</span>
              </>
            ) : (
              <>
                <Download size={16} />
                <span>Download GDT Purchase Record (.xlsx)</span>
              </>
            )}
          </button>
        </div>

        {/* Live Filter Stats & Sample Loader */}
        <div
          style={{
            background: '#F0FDFA',
            borderRadius: '12px',
            border: '1px solid #CCFBF1',
            padding: '14px 18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap' }}>
            <div>
              <span style={{ fontSize: '11px', color: '#0F766E', fontWeight: 600 }}>MONTHLY EXPENSES</span>
              <div style={{ fontSize: '16px', fontWeight: 800, color: '#134E4A', marginTop: '2px' }}>
                {expenseReceipts.length} Expenses
              </div>
            </div>
            <div style={{ borderLeft: '1px solid #99F6E4', paddingLeft: '16px' }}>
              <span style={{ fontSize: '11px', color: '#0F766E', fontWeight: 600 }}>PURCHASE TOTAL ({baseCurrency})</span>
              <div style={{ fontSize: '16px', fontWeight: 800, color: '#0F766E', marginTop: '2px' }}>
                {baseCurrency === 'USD' ? `$${expenseTotalUsd.toFixed(2)}` : `${Math.round(expenseTotalKhr).toLocaleString()} ៛`}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
