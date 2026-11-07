'use client';

import React, { useState } from 'react';
import {
  FileSpreadsheet,
  Download,
  PieChart,
  CheckCircle,
  AlertCircle,
  RefreshCw,
  Sparkles,
  ShieldCheck,
} from 'lucide-react';
import { useDemo } from '@/context/DemoContext';

export default function DemoReportsPage() {
  const { receipts, baseCurrency, exchangeRate, totalSpendKhr, totalSpendUsd, categories } = useDemo();
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [downloadSuccess, setDownloadSuccess] = useState<boolean>(false);

  const isUsd = baseCurrency === 'USD';

  // Category breakdown calculation
  const approved = receipts.filter((r) => r.status === 'APPROVED' || r.status === 'REIMBURSED');

  const categoryTotals = categories.map((cat) => {
    const total = approved
      .filter((r) => (r.expenseCode || '').toLowerCase() === cat.toLowerCase())
      .reduce((sum, r) => {
        if (isUsd) {
          return sum + (r.currency === 'USD' ? r.total : r.total / exchangeRate);
        }
        return sum + (r.currency === 'USD' ? r.total * exchangeRate : r.total);
      }, 0);

    const baseTotal = isUsd ? totalSpendUsd : totalSpendKhr;
    const pct = baseTotal > 0 ? Math.round((total / baseTotal) * 100) : 0;

    return { name: cat, total, pct };
  });

  // Total VAT
  const totalVatKhr = approved.reduce((sum, r) => {
    const vatVal = r.vat || 0;
    return sum + (r.currency === 'USD' ? vatVal * exchangeRate : vatVal);
  }, 0);

  const totalVatUsd = approved.reduce((sum, r) => {
    const vatVal = r.vat || 0;
    return sum + (r.currency === 'USD' ? vatVal : vatVal / exchangeRate);
  }, 0);

  // Trigger Excel Export via BFF POST /api/export
  const handleExportExcel = async () => {
    setIsExporting(true);
    setDownloadSuccess(false);

    try {
      const res = await fetch('/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(receipts),
      });

      if (!res.ok) {
        throw new Error('Failed to generate demo excel ledger');
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Komnottra_Demo_Expense_Ledger_2026.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);

      setDownloadSuccess(true);
    } catch (err) {
      console.error('Export error:', err);
      alert('Could not generate Excel file. Please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Title */}
      <div>
        <h1 style={{ fontSize: '24px', fontWeight: 800, margin: '0 0 6px 0', color: '#1F1916' }}>
          Official Reporting & Tax Ledger
        </h1>
        <p style={{ margin: 0, color: '#6B5E55', fontSize: '14px' }}>
          Real-time dual-currency analytics and one-click Cambodian GDT-ready Excel export.
        </p>
      </div>

      {/* The Big Excel Export Card */}
      <div
        style={{
          background: 'linear-gradient(135deg, #7A222B 0%, #4E1218 100%)',
          color: '#FFFFFF',
          borderRadius: '16px',
          padding: '28px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '20px',
          boxShadow: '0 8px 24px rgba(122, 34, 43, 0.25)',
        }}
      >
        <div style={{ maxWidth: '540px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <span style={{ background: '#E8BA5A', color: '#1F1916', fontSize: '11px', fontWeight: 800, padding: '3px 8px', borderRadius: '12px', textTransform: 'uppercase' }}>
              One-Click Accountant Export
            </span>
            <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.7)' }}>
              Openpyxl Engine
            </span>
          </div>
          <h2 style={{ fontSize: '22px', fontWeight: 800, margin: '0 0 8px 0', color: '#FFFFFF' }}>
            Download Cambodian Expense Ledger (.xlsx)
          </h2>
          <p style={{ margin: 0, color: 'rgba(255,255,255,0.85)', fontSize: '13px', lineHeight: 1.6 }}>
            Includes all active receipts from your sandbox, royal burgundy headers, auto-calculated VAT (10%), formula injection protection (CWE-1236), and NBC rate equivalents.
          </p>
        </div>

        <div>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={isExporting}
            style={{
              background: '#E8BA5A',
              color: '#1F1916',
              border: 'none',
              padding: '14px 24px',
              borderRadius: '12px',
              fontSize: '15px',
              fontWeight: 800,
              cursor: isExporting ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '10px',
              boxShadow: '0 4px 14px rgba(0,0,0,0.2)',
              transition: 'all 0.15s ease',
            }}
          >
            {isExporting ? (
              <>
                <RefreshCw size={18} style={{ animation: 'spin 1s linear infinite' }} />
                <span>Generating Spreadsheet...</span>
              </>
            ) : (
              <>
                <Download size={18} />
                <span>Export to Excel (.xlsx)</span>
              </>
            )}
          </button>
        </div>
      </div>

      {downloadSuccess && (
        <div style={{ background: '#E6F4EA', border: '1px solid #A8DAB5', color: '#137333', padding: '14px 18px', borderRadius: '10px', fontSize: '14px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <CheckCircle size={18} />
          <span>
            <strong>Success!</strong> `Komnottra_Demo_Expense_Ledger_2026.xlsx` has been downloaded to your device. Open it in Microsoft Excel, Apple Numbers, or Google Sheets!
          </span>
        </div>
      )}

      {/* Analytics Breakdown */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px' }}>
        {/* Category Breakdown */}
        <div style={{ background: '#FFFFFF', borderRadius: '14px', border: '1px solid #EFE8DE', padding: '22px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: '#1F1916' }}>
              Spending by Category
            </h3>
            <PieChart size={18} color="#7A222B" />
          </div>

          {approved.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '28px 12px', color: '#8C8075', fontSize: '13px', lineHeight: 1.5 }}>
              No approved receipts yet. Scanned and approved receipts will automatically appear in this category breakdown.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {categoryTotals.map((cat) => (
                <div key={cat.name}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '6px' }}>
                    <span style={{ fontWeight: 600, color: '#1F1916' }}>{cat.name}</span>
                    <span style={{ fontWeight: 700, color: '#7A222B' }}>
                      {isUsd ? `$${cat.total.toFixed(2)}` : `${Math.round(cat.total).toLocaleString()} ៛`} ({cat.pct}%)
                    </span>
                  </div>
                  <div style={{ width: '100%', height: '8px', background: '#F4EFE6', borderRadius: '4px', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${cat.pct}%`,
                        height: '100%',
                        background: cat.name === 'Meals' ? '#7A222B' : cat.name === 'Transport' ? '#E8BA5A' : '#0D9488',
                        borderRadius: '4px',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* GDT Tax Compliance Summary */}
        <div style={{ background: '#FFFFFF', borderRadius: '14px', border: '1px solid #EFE8DE', padding: '22px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: '#1F1916' }}>
              GDT Tax & VAT Overview
            </h3>
            <ShieldCheck size={18} color="#0D9488" />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ background: '#FAF7F2', padding: '14px', borderRadius: '10px' }}>
              <div style={{ fontSize: '11px', color: '#8C8075', fontWeight: 700, textTransform: 'uppercase' }}>
                Total Recoverable Input VAT (10%)
              </div>
              <div style={{ fontSize: '20px', fontWeight: 800, color: '#0D9488', marginTop: '4px' }}>
                {isUsd ? `$${totalVatUsd.toFixed(2)}` : `${Math.round(totalVatKhr).toLocaleString()} ៛`}
              </div>
              <div style={{ fontSize: '11px', color: '#8C8075', marginTop: '2px' }}>
                Auto-aggregated from official GDT registered receipts
              </div>
            </div>

            <div style={{ background: '#FAF7F2', padding: '14px', borderRadius: '10px' }}>
              <div style={{ fontSize: '11px', color: '#8C8075', fontWeight: 700, textTransform: 'uppercase' }}>
                Active Operational Exchange Rate
              </div>
              <div style={{ fontSize: '16px', fontWeight: 800, color: '#1F1916', marginTop: '4px' }}>
                1 USD = {exchangeRate.toLocaleString()} KHR
              </div>
              <div style={{ fontSize: '11px', color: '#8C8075', marginTop: '2px' }}>
                Synchronized with the National Bank of Cambodia (NBC)
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

