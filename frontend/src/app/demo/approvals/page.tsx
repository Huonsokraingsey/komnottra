'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  CheckSquare,
  CheckCircle,
  XCircle,
  ShieldCheck,
  Clock,
  ArrowRight,
  Eye,
  Camera,
} from 'lucide-react';
import { useDemo } from '@/context/DemoContext';

export default function DemoApprovalsPage() {
  const { receipts, approveReceipt, rejectReceipt, exchangeRate, setSelectedReceiptForModal } = useDemo();
  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('PENDING');

  const filteredReceipts = receipts.filter((r) => {
    if (filter === 'ALL') return true;
    return r.status === filter;
  });

  const pendingCount = receipts.filter((r) => r.status === 'PENDING').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Title */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 800, margin: '0 0 6px 0', color: '#1F1916' }}>
            Finance Approvals Queue
          </h1>
          <p style={{ margin: 0, color: '#6B5E55', fontSize: '14px' }}>
            Review and approve team receipts before they enter the official tax ledger.
          </p>
        </div>

        {/* Filter Pills */}
        <div style={{ background: '#FFFFFF', padding: '4px', borderRadius: '10px', border: '1px solid #EFE8DE', display: 'flex', gap: '4px' }}>
          {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              style={{
                border: 'none',
                background: filter === tab ? '#7A222B' : 'transparent',
                color: filter === tab ? '#FFFFFF' : '#6B5E55',
                padding: '6px 14px',
                borderRadius: '8px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              {tab === 'PENDING' ? `Pending (${pendingCount})` : tab}
            </button>
          ))}
        </div>
      </div>

      {/* Receipts List */}
      {receipts.length === 0 ? (
        <div style={{ background: '#FFFFFF', padding: '56px 24px', textAlign: 'center', borderRadius: '14px', border: '1px solid #EFE8DE' }}>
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
              margin: '0 auto 14px auto',
            }}
          >
            <CheckSquare size={26} />
          </div>
          <div style={{ fontSize: '16px', fontWeight: 800, color: '#1F1916' }}>
            Approval Queue Empty
          </div>
          <div style={{ fontSize: '13px', color: '#6B5E55', marginTop: '6px', maxWidth: '340px', margin: '6px auto 16px auto', lineHeight: 1.5 }}>
            No receipts submitted yet. Scan a receipt to test the approval and rejection workflow.
          </div>
          <Link
            href="/demo/scan"
            style={{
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
            <Camera size={15} /> Scan a Receipt
          </Link>
        </div>
      ) : filteredReceipts.length === 0 ? (
        <div style={{ background: '#FFFFFF', padding: '48px 24px', textAlign: 'center', borderRadius: '14px', border: '1px solid #EFE8DE' }}>
          <CheckCircle size={40} color="#10B981" style={{ margin: '0 auto 12px auto' }} />
          <div style={{ fontSize: '16px', fontWeight: 800, color: '#1F1916' }}>
            No receipts found in this category
          </div>
          <div style={{ fontSize: '13px', color: '#8C8075', marginTop: '4px' }}>
            All pending submissions have been reviewed.
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {filteredReceipts.map((r) => {
            const isPending = r.status === 'PENDING';
            return (
              <div
                key={r.id}
                style={{
                  background: '#FFFFFF',
                  borderRadius: '12px',
                  border: '1px solid #EFE8DE',
                  padding: '18px 20px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '16px',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.02)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: '240px' }}>
                  <div
                    style={{
                      width: '42px',
                      height: '42px',
                      borderRadius: '10px',
                      background: '#F8F5EE',
                      border: '1px solid #E2D9CD',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#7A222B',
                    }}
                  >
                    <CheckSquare size={20} />
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '15px', fontWeight: 800, color: '#1F1916' }}>{r.payee}</span>
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: 800,
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background: r.type === 'INCOME' ? '#E6F4EA' : '#FCE8E6',
                          color: r.type === 'INCOME' ? '#0F766E' : '#7A222B',
                        }}
                      >
                        {r.type === 'INCOME' ? 'INCOME' : 'EXPENSE'}
                      </span>
                      {r.vendorTin && (
                        <span style={{ fontSize: '10px', color: '#0D9488', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                          <ShieldCheck size={12} /> TIN Verified
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '12px', color: '#8C8075', marginTop: '2px' }}>
                      {r.date} · Submitted by {r.claimant?.name || 'Staff Member'} · {r.expenseCode || 'General'}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '16px', fontWeight: 800, color: r.type === 'INCOME' ? '#0D9488' : '#7A222B' }}>
                      {r.type === 'INCOME' ? '+' : '-'}{r.currency === 'USD' ? `$${r.total.toFixed(2)}` : `${r.total.toLocaleString()} ៛`}
                    </div>
                    <div style={{ fontSize: '11px', color: '#8C8075' }}>
                      {r.currency === 'USD'
                        ? `≈ ${(r.total * exchangeRate).toLocaleString()} ៛`
                        : `≈ $${(r.total / exchangeRate).toFixed(2)}`}
                    </div>
                  </div>

                  {isPending ? (
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => rejectReceipt(r.id)}
                        style={{
                          background: '#FCE8E6',
                          border: 'none',
                          color: '#C5221F',
                          padding: '8px 12px',
                          borderRadius: '8px',
                          fontSize: '12px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <XCircle size={14} /> Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => approveReceipt(r.id)}
                        style={{
                          background: '#137333',
                          border: 'none',
                          color: '#FFFFFF',
                          padding: '8px 14px',
                          borderRadius: '8px',
                          fontSize: '12px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <CheckCircle size={14} /> Approve
                      </button>
                    </div>
                  ) : (
                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: 800,
                        padding: '4px 10px',
                        borderRadius: '6px',
                        background: r.status === 'APPROVED' ? '#E6F4EA' : '#FCE8E6',
                        color: r.status === 'APPROVED' ? '#137333' : '#C5221F',
                      }}
                    >
                      {r.status}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => setSelectedReceiptForModal(r)}
                    style={{
                      background: '#F4EFE6',
                      border: 'none',
                      color: '#1F1916',
                      padding: '8px',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      display: 'flex',
                    }}
                    title="View details"
                  >
                    <Eye size={16} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

