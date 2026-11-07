'use client';

import React from 'react';
import Link from 'next/link';
import {
  Camera,
  ArrowRight,
  TrendingUp,
  Clock,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  FileSpreadsheet,
  Receipt,
  Sparkles,
} from 'lucide-react';
import { useDemo } from '@/context/DemoContext';

export default function DemoHomePage() {
  const {
    receipts,
    baseCurrency,
    setBaseCurrency,
    exchangeRate,
    setExchangeRate,
    totalSpendKhr,
    totalSpendUsd,
    approvedCount,
    pendingCount,
    setSelectedReceiptForModal,
  } = useDemo();

  const isUsd = baseCurrency === 'USD';
  const displayTotal = isUsd
    ? `$${totalSpendUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `${Math.round(totalSpendKhr).toLocaleString()} ៛`;

  const subTotal = isUsd
    ? `≈ ${Math.round(totalSpendKhr).toLocaleString()} ៛`
    : `≈ $${totalSpendUsd.toFixed(2)}`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Pitch Deck Notice Bar */}
      <div
        style={{
          background: 'linear-gradient(135deg, #FFF8E6 0%, #FEF3C7 100%)',
          border: '1px solid #FCD34D',
          borderRadius: '12px',
          padding: '14px 18px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ background: '#F59E0B', color: '#FFFFFF', padding: '6px', borderRadius: '8px', display: 'flex' }}>
            <Sparkles size={18} />
          </div>
          <div>
            <div style={{ fontSize: '14px', fontWeight: 800, color: '#92400E' }}>
              Welcome to the Komnottra Live Interactive Sandbox!
            </div>
            <div style={{ fontSize: '12px', color: '#B45309' }}>
              All interactions run locally on your device. Test scanning a receipt or exporting an Excel ledger right now.
            </div>
          </div>
        </div>
        <Link
          href="/demo/scan"
          style={{
            background: '#7A222B',
            color: '#FFFFFF',
            padding: '8px 16px',
            borderRadius: '8px',
            fontSize: '12px',
            fontWeight: 700,
            textDecoration: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <Camera size={14} /> Scan a Test Receipt →
        </Link>
      </div>

      {/* Header Controls: Currency Toggle & NBC Rate */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '14px',
          background: '#FFFFFF',
          padding: '16px 20px',
          borderRadius: '14px',
          border: '1px solid #EFE8DE',
        }}
      >
        <div>
          <div style={{ fontSize: '11px', color: '#8C8075', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Dual-Currency Bookkeeping
          </div>
          <div style={{ fontSize: '16px', fontWeight: 800, color: '#1F1916' }}>
            Master Ledger ({baseCurrency})
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          {/* Currency Toggle */}
          <div
            style={{
              background: '#F4EFE6',
              padding: '3px',
              borderRadius: '24px',
              display: 'flex',
              alignItems: 'center',
            }}
          >
            <button
              type="button"
              onClick={() => setBaseCurrency('KHR')}
              style={{
                border: 'none',
                background: baseCurrency === 'KHR' ? '#7A222B' : 'transparent',
                color: baseCurrency === 'KHR' ? '#FFFFFF' : '#6B5E55',
                padding: '6px 14px',
                borderRadius: '20px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              ៛ Khmer Riel
            </button>
            <button
              type="button"
              onClick={() => setBaseCurrency('USD')}
              style={{
                border: 'none',
                background: baseCurrency === 'USD' ? '#7A222B' : 'transparent',
                color: baseCurrency === 'USD' ? '#FFFFFF' : '#6B5E55',
                padding: '6px 14px',
                borderRadius: '20px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              $ US Dollar
            </button>
          </div>

          {/* NBC Live Rate Box */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              background: '#F8F5EE',
              border: '1px solid #EFE8DE',
              padding: '6px 12px',
              borderRadius: '8px',
              fontSize: '12px',
            }}
          >
            <span style={{ color: '#8C8075', fontWeight: 600 }}>1$ =</span>
            <input
              type="number"
              value={exchangeRate}
              onChange={(e) => setExchangeRate(Number(e.target.value) || 4100)}
              style={{
                width: '60px',
                border: 'none',
                background: 'transparent',
                fontWeight: 800,
                color: '#7A222B',
                textAlign: 'right',
                outline: 'none',
              }}
            />
            <span style={{ color: '#8C8075', fontWeight: 700 }}>៛ (NBC)</span>
          </div>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
        <div style={{ background: '#FFFFFF', padding: '18px', borderRadius: '12px', border: '1px solid #EFE8DE' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#8C8075', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase' }}>Total Expenses</span>
            <TrendingUp size={16} color="#7A222B" />
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#7A222B' }}>{displayTotal}</div>
          <div style={{ fontSize: '12px', color: '#8C8075', marginTop: '4px' }}>{subTotal}</div>
        </div>

        <div style={{ background: '#FFFFFF', padding: '18px', borderRadius: '12px', border: '1px solid #EFE8DE' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#8C8075', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase' }}>Approved Receipts</span>
            <CheckCircle2 size={16} color="#10B981" />
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#1F1916' }}>{approvedCount} Receipts</div>
          <div style={{ fontSize: '12px', color: '#10B981', fontWeight: 600, marginTop: '4px' }}>Verified & Booked</div>
        </div>

        <div style={{ background: '#FFFFFF', padding: '18px', borderRadius: '12px', border: '1px solid #EFE8DE' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#8C8075', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase' }}>Pending Approvals</span>
            <AlertCircle size={16} color="#F59E0B" />
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: pendingCount > 0 ? '#B45309' : '#1F1916' }}>
            {pendingCount} Pending
          </div>
          <div style={{ fontSize: '12px', color: '#8C8075', marginTop: '4px' }}>
            <Link href="/demo/approvals" style={{ color: '#7A222B', fontWeight: 700, textDecoration: 'none' }}>
              Review queue →
            </Link>
          </div>
        </div>

        <div style={{ background: '#FFFFFF', padding: '18px', borderRadius: '12px', border: '1px solid #EFE8DE' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#8C8075', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase' }}>Manual Typing Saved</span>
            <Clock size={16} color="#0D9488" />
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#0D9488' }}>14.2 Hours</div>
          <div style={{ fontSize: '12px', color: '#8C8075', marginTop: '4px' }}>Gemini AI extraction</div>
        </div>
      </div>

      {/* Receipts Table */}
      <div style={{ background: '#FFFFFF', borderRadius: '14px', border: '1px solid #EFE8DE', overflow: 'hidden' }}>
        <div style={{ padding: '18px 20px', borderBottom: '1px solid #EFE8DE', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <h2 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: '#1F1916' }}>
              Demo Ledger Transactions
            </h2>
            <div style={{ fontSize: '12px', color: '#8C8075' }}>
              Tap any receipt to inspect the line items, VAT, and AI confidence score
            </div>
          </div>
          <Link
            href="/demo/reports"
            style={{
              fontSize: '12px',
              fontWeight: 700,
              color: '#7A222B',
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
            }}
          >
            <FileSpreadsheet size={14} /> Export to Excel (.xlsx) →
          </Link>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
            <thead>
              <tr style={{ background: '#F8F5EE', borderBottom: '1px solid #EFE8DE', color: '#6B5E55', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                <th style={{ padding: '12px 16px' }}>Date</th>
                <th style={{ padding: '12px 16px' }}>Vendor / Payee</th>
                <th style={{ padding: '12px 16px' }}>TIN Status</th>
                <th style={{ padding: '12px 16px' }}>Category</th>
                <th style={{ padding: '12px 16px' }}>Status</th>
                <th style={{ padding: '12px 16px', textAlign: 'right' }}>Amount</th>
                <th style={{ padding: '12px 16px', textAlign: 'center' }}>Inspect</th>
              </tr>
            </thead>
            <tbody>
              {receipts.map((r, idx) => {
                const isApproved = r.status === 'APPROVED';
                return (
                  <tr
                    key={r.id || idx}
                    onClick={() => setSelectedReceiptForModal(r)}
                    style={{
                      borderBottom: '1px solid #EFE8DE',
                      cursor: 'pointer',
                      transition: 'background 0.15s ease',
                      backgroundColor: idx % 2 === 0 ? '#FFFFFF' : '#FCFAF7',
                    }}
                  >
                    <td style={{ padding: '14px 16px', whiteSpace: 'nowrap', color: '#6B5E55' }}>{r.date}</td>
                    <td style={{ padding: '14px 16px' }}>
                      <div style={{ fontWeight: 700, color: '#1F1916' }}>{r.payee}</div>
                      <div style={{ fontSize: '11px', color: '#8C8075' }}>#{r.receiptNo || '—'}</div>
                    </td>
                    <td style={{ padding: '14px 16px' }}>
                      {r.vendorTin ? (
                        <span style={{ fontSize: '11px', color: '#0D9488', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                          <ShieldCheck size={13} /> {r.vendorTin}
                        </span>
                      ) : (
                        <span style={{ fontSize: '11px', color: '#8C8075' }}>Unregistered</span>
                      )}
                    </td>
                    <td style={{ padding: '14px 16px' }}>
                      <span
                        style={{
                          background: '#F4EFE6',
                          color: '#6B5E55',
                          fontSize: '11px',
                          fontWeight: 700,
                          padding: '3px 8px',
                          borderRadius: '6px',
                        }}
                      >
                        {r.expenseCode || 'General'}
                      </span>
                    </td>
                    <td style={{ padding: '14px 16px' }}>
                      <span
                        style={{
                          fontSize: '11px',
                          fontWeight: 800,
                          padding: '3px 8px',
                          borderRadius: '6px',
                          background: isApproved ? '#E6F4EA' : r.status === 'REJECTED' ? '#FCE8E6' : '#FEF3C7',
                          color: isApproved ? '#137333' : r.status === 'REJECTED' ? '#C5221F' : '#B45309',
                        }}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td style={{ padding: '14px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ fontWeight: 800, color: '#1F1916' }}>
                        {r.currency === 'USD' ? `$${r.total.toFixed(2)}` : `${r.total.toLocaleString()} ៛`}
                      </div>
                      <div style={{ fontSize: '10px', color: '#8C8075' }}>
                        {r.currency === 'USD'
                          ? `≈ ${(r.total * exchangeRate).toLocaleString()} ៛`
                          : `≈ $${(r.total / exchangeRate).toFixed(2)}`}
                      </div>
                    </td>
                    <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                      <button
                        type="button"
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#7A222B',
                          fontWeight: 700,
                          cursor: 'pointer',
                          fontSize: '12px',
                        }}
                      >
                        Inspect →
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

