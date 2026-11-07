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
  Receipt,
  Sparkles,
  ArrowUpRight,
  ArrowDownLeft,
} from 'lucide-react';
import { useDemo } from '@/context/DemoContext';
import styles from '../demo.module.css';

export default function DemoHomePage() {
  const {
    receipts,
    baseCurrency,
    setBaseCurrency,
    exchangeRate,
    setExchangeRate,
    totalExpenseKhr,
    totalExpenseUsd,
    totalIncomeKhr,
    totalIncomeUsd,
    approvedCount,
    pendingCount,
    setSelectedReceiptForModal,
  } = useDemo();

  const isUsd = baseCurrency === 'USD';

  // Income Display
  const displayIncome = isUsd
    ? `$${totalIncomeUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `${Math.round(totalIncomeKhr).toLocaleString()} ៛`;

  const subIncome = isUsd
    ? `≈ ${Math.round(totalIncomeKhr).toLocaleString()} ៛`
    : `≈ $${totalIncomeUsd.toFixed(2)}`;

  // Expense Display
  const displayExpense = isUsd
    ? `$${totalExpenseUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `${Math.round(totalExpenseKhr).toLocaleString()} ៛`;

  const subExpense = isUsd
    ? `≈ ${Math.round(totalExpenseKhr).toLocaleString()} ៛`
    : `≈ $${totalExpenseUsd.toFixed(2)}`;

  return (
    <div className={styles.homeContainer}>
      {/* Header Controls: Currency Toggle & Exchange Rate */}
      <div className={styles.exchangeRateCard}>
        <div className={styles.exchangeRateTitle}>
          Exchange rate
        </div>

        <div className={styles.exchangeRateControls}>
          {/* Currency Toggle */}
          <div className={styles.currencyToggle}>
            <button
              type="button"
              onClick={() => setBaseCurrency('KHR')}
              className={`${styles.currencyToggleBtn} ${baseCurrency === 'KHR' ? styles.currencyToggleBtnActive : ''}`}
            >
              ៛ Khmer Riel
            </button>
            <button
              type="button"
              onClick={() => setBaseCurrency('USD')}
              className={`${styles.currencyToggleBtn} ${baseCurrency === 'USD' ? styles.currencyToggleBtnActive : ''}`}
            >
              $ US Dollar
            </button>
          </div>

          {/* Live Rate Box */}
          <div className={styles.liveRateBox}>
            <span style={{ color: '#8C8075', fontWeight: 600 }}>1$ =</span>
            <input
              type="number"
              value={exchangeRate}
              onChange={(e) => setExchangeRate(Number(e.target.value) || 4100)}
              style={{
                width: '56px',
                border: 'none',
                background: 'transparent',
                fontWeight: 800,
                color: '#7A222B',
                textAlign: 'right',
                outline: 'none',
              }}
            />
            <span style={{ color: '#8C8075', fontWeight: 700 }}>៛</span>
          </div>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className={styles.kpiGrid}>
        {/* Total Income */}
        <div className={styles.kpiCard}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#8C8075', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase' }}>Total Income</span>
            <ArrowDownLeft size={16} color="#0D9488" />
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#0D9488' }}>{displayIncome}</div>
          <div style={{ fontSize: '12px', color: '#8C8075', marginTop: '4px' }}>{subIncome}</div>
        </div>

        {/* Total Expenses */}
        <div className={styles.kpiCard}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#8C8075', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase' }}>Total Expenses</span>
            <ArrowUpRight size={16} color="#7A222B" />
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#7A222B' }}>{displayExpense}</div>
          <div style={{ fontSize: '12px', color: '#8C8075', marginTop: '4px' }}>{subExpense}</div>
        </div>

        {/* Approved Receipts */}
        <div className={styles.kpiCard}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#8C8075', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase' }}>Approved Receipts</span>
            <CheckCircle2 size={16} color="#10B981" />
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#1F1916' }}>{approvedCount} Receipts</div>
          <div style={{ fontSize: '12px', color: '#10B981', fontWeight: 600, marginTop: '4px' }}>Verified & Booked</div>
        </div>

        {/* Pending Approvals */}
        <div className={styles.kpiCard}>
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
      </div>

      {/* Receipts Table */}
      <div style={{ background: '#FFFFFF', borderRadius: '14px', border: '1px solid #EFE8DE', overflow: 'hidden' }}>
        <div style={{ padding: '18px 20px', borderBottom: '1px solid #EFE8DE', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <h2 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: '#1F1916' }}>
              Transactions
            </h2>
            <div style={{ fontSize: '12px', color: '#8C8075', marginTop: '2px' }}>
              Tap any receipt to inspect the line items, VAT, and AI confidence score
            </div>
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
            <thead>
              <tr style={{ background: '#F8F5EE', borderBottom: '1px solid #EFE8DE', color: '#6B5E55', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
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
                  <td
                    colSpan={8}
                    style={{
                      textAlign: 'center',
                      padding: '56px 20px',
                      color: '#8C8075',
                      background: '#FFFFFF',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '12px',
                        maxWidth: '360px',
                        margin: '0 auto',
                      }}
                    >
                      <div
                        style={{
                          width: '52px',
                          height: '52px',
                          borderRadius: '50%',
                          background: '#F8F5EE',
                          border: '1px solid #EFE8DE',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: '#7A222B',
                        }}
                      >
                        <Receipt size={24} />
                      </div>
                      <div style={{ fontSize: '16px', fontWeight: 800, color: '#1F1916' }}>
                        No Transactions Yet
                      </div>
                      <div style={{ fontSize: '13px', color: '#6B5E55', lineHeight: 1.5 }}>
                        Your ledger is clean. Scan or upload a receipt to begin tracking your expenses.
                      </div>
                      <Link
                        href="/demo/scan"
                        style={{
                          marginTop: '6px',
                          background: '#7A222B',
                          color: '#FFFFFF',
                          padding: '9px 18px',
                          borderRadius: '8px',
                          fontSize: '13px',
                          fontWeight: 700,
                          textDecoration: 'none',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          boxShadow: '0 2px 8px rgba(122, 34, 43, 0.2)',
                        }}
                      >
                        <Camera size={15} /> Scan Receipt
                      </Link>
                    </div>
                  </td>
                </tr>
              ) : (
                receipts.map((r, idx) => {
                  const isApproved = r.status === 'APPROVED';
                  const isIncome = r.type === 'INCOME';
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
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 800,
                            padding: '3px 8px',
                            borderRadius: '6px',
                            background: isIncome ? '#E6F4EA' : '#FCE8E6',
                            color: isIncome ? '#0F766E' : '#7A222B',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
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
                        <div style={{ fontWeight: 800, color: isIncome ? '#0D9488' : '#1F1916' }}>
                          {isIncome ? '+' : '-'}{r.currency === 'USD' ? `$${r.total.toFixed(2)}` : `${r.total.toLocaleString()} ៛`}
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
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

