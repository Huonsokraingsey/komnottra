'use client';

import React, { useState, useRef, useEffect, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import {
  Camera,
  Upload,
  CheckCircle2,
  Trash2,
  ChevronRight,
  ExternalLink,
  Plus,
  X,
  Check,
  Loader2,
  ShieldCheck,
  TrendingUp,
  RotateCw,
  Split,
  AlertTriangle,
} from 'lucide-react';
import { useCamera } from '@/context/CameraContext';
import { useUI } from '@/context/UIContext';
import { useRefreshReceipts } from '@/hooks/useReceipts';
import { useCurrentUser } from '@/hooks/useSession';
import { useWorkspaceInfo } from '@/hooks/useWorkspaceSettings';
import { toIsoDate } from '@/lib/dateUtils';
import { usePlanUsage, receiptsLeft, formatResetDate } from '@/lib/usePlanUsage';
import { ReceiptLineItem } from '@/types';
import styles from '@/styles/dashboard.module.css';
import pageStyles from '@/app/page.module.css';

export interface StagedScanCard {
  id: string;
  imageUrl: string;
  payee: string;
  receiptNo: string;
  date: string;
  total: number;
  currency: 'KHR' | 'USD';
  vat: number;
  vendorTin: string;
  category: string;
  department: string;
  description: string;
  type: 'EXPENSE' | 'INCOME';
  isReviewed?: boolean;
  qty?: number | string;
  items?: ReceiptLineItem[];
  rotation?: number;
  warning?: string; // from the scan, e.g. items don't add up to the total
}

function StagedCardEditModal({
  item,
  categories,
  departments,
  exchangeRate,
  onSave,
  onDelete,
  onSplit,
  onClose,
}: {
  item: StagedScanCard;
  categories: string[];
  departments: string[];
  exchangeRate: number;
  onSave: (updated: StagedScanCard) => void;
  onDelete: (id: string) => void;
  onSplit?: (id: string) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState<StagedScanCard>(() => {
    let initialItems = item.items && item.items.length > 0 ? [...item.items] : [];
    if (initialItems.length === 0) {
      initialItems = [
        {
          name: '',
          qty: 1,
          unitPrice: null,
          total: null,
        },
      ];
    }
    return {
      ...item,
      date: toIsoDate(item.date) || item.date || new Date().toISOString().split('T')[0],
      items: initialItems,
    };
  });

  const [rotation, setRotation] = useState<number>(item.rotation || 0);

  const handleRotate = () => {
    const nextRot = (rotation + 90) % 360;
    setRotation(nextRot);
    setForm((prev) => ({ ...prev, rotation: nextRot }));
  };

  const handleFieldChange = (field: keyof StagedScanCard, value: any) => {
    setForm((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleItemChange = (index: number, field: keyof ReceiptLineItem, value: any) => {
    setForm((prev) => {
      const updated = [...(prev.items || [])];
      const cur = { ...updated[index], [field]: value };

      if (field === 'qty') {
        const q = parseFloat(String(value)) || 0;
        const up = cur.unitPrice != null ? parseFloat(String(cur.unitPrice)) : null;
        if (up != null && !isNaN(up) && q > 0) {
          cur.total = parseFloat((q * up).toFixed(2));
        }
      } else if (field === 'unitPrice') {
        const up = value === '' ? null : parseFloat(String(value));
        const q = parseFloat(String(cur.qty)) || 1;
        if (up != null && !isNaN(up) && q > 0) {
          cur.total = parseFloat((q * up).toFixed(2));
        }
      } else if (field === 'total') {
        const tot = value === '' ? null : parseFloat(String(value));
        const q = parseFloat(String(cur.qty)) || 1;
        if (tot != null && !isNaN(tot) && q > 0) {
          cur.unitPrice = parseFloat((tot / q).toFixed(2));
        }
      }

      updated[index] = cur;

      const newTotalQty = updated.reduce((sum, it) => sum + (parseFloat(String(it.qty)) || 1), 0);

      return {
        ...prev,
        items: updated,
        qty: newTotalQty > 0 ? newTotalQty : prev.qty,
      };
    });
  };

  const handleAddItem = () => {
    setForm((prev) => ({
      ...prev,
      items: [
        ...(prev.items || []),
        { name: '', qty: 1, unitPrice: null, total: null },
      ],
    }));
  };

  const handleRemoveItem = (index: number) => {
    setForm((prev) => {
      const updated = (prev.items || []).filter((_, idx) => idx !== index);
      const safeItems = updated.length > 0 ? updated : [{ name: '', qty: 1, unitPrice: null, total: null }];
      const newTotalQty = safeItems.reduce((sum, it) => sum + (parseFloat(String(it.qty)) || 1), 0);
      return {
        ...prev,
        items: safeItems,
        qty: newTotalQty > 0 ? newTotalQty : 1,
      };
    });
  };

  const itemsSum = (form.items || []).reduce((acc, it) => acc + (parseFloat(String(it.total || 0)) || 0), 0);

  const handleSave = () => {
    const totalNum = parseFloat(String(form.total)) || 0;
    const vatNum = parseFloat(String(form.vat)) || 0;
    const cleanItems = (form.items || []).filter((it) => it.name && it.name.trim());
    const qtyVal = cleanItems.reduce((acc, it) => acc + (parseFloat(String(it.qty)) || 1), 0) || (parseFloat(String(form.qty)) || 1);

    onSave({
      ...form,
      total: totalNum,
      vat: vatNum,
      qty: qtyVal,
      description: (form.description || '').trim(),
      items: cleanItems.length > 0 ? cleanItems : (form.items || []),
      date: toIsoDate(form.date) || form.date || new Date().toISOString().split('T')[0],
      isReviewed: true,
    });
  };

  const isIncome = form.type === 'INCOME';

  const allCategories = Array.from(
    new Set(
      [...(categories || []), form.category, 'Meals', 'Transport', 'Office supplies', 'Utilities', 'Other'].filter(
        Boolean
      )
    )
  ) as string[];

  const allDepartments = Array.from(
    new Set(
      [...(departments || []), form.department, 'Administration', 'Sales', 'Engineering', 'Operations'].filter(
        Boolean
      )
    )
  ) as string[];

  const numTotal = parseFloat(String(form.total)) || 0;
  const isUsd = form.currency === 'USD';
  const convertedAmount = isUsd ? Math.round(numTotal * exchangeRate) : numTotal / exchangeRate;
  const formattedConverted = isUsd
    ? `≈ ${convertedAmount.toLocaleString()} ៛ (at rate 1 USD = ${exchangeRate.toLocaleString()} KHR)`
    : `≈ $${convertedAmount.toFixed(2)} USD (at rate 1 USD = ${exchangeRate.toLocaleString()} KHR)`;

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div className={styles.modalContainer} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className={styles.modalHeader}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 800,
                padding: '3px 8px',
                borderRadius: '6px',
                background: isIncome ? '#CCFBF1' : '#FCE8E6',
                color: isIncome ? '#0F766E' : '#991B1B',
              }}
            >
              {isIncome ? 'INCOME' : 'EXPENSE'}
            </span>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 800,
                padding: '3px 8px',
                borderRadius: '6px',
                background: '#FEF3C7',
                color: '#92400E',
              }}
            >
              STAGED DRAFT
            </span>
            <span style={{ fontSize: '13px', fontWeight: 700, color: '#6B5E55' }}>
              Receipt #{form.receiptNo || '—'} · {toIsoDate(form.date) || form.date}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{
              background: '#F8F5EE',
              border: '1px solid #E2D9CD',
              borderRadius: '50%',
              width: '32px',
              height: '32px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: '#6B5E55',
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* 2-Block Body */}
        <div className={styles.modalBody}>
          {/* Block 1: Receipt Photo Preview */}
          <div className={styles.modalImageBlock}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                width: '100%',
                marginBottom: '8px',
              }}
            >
              <span style={{ fontSize: '12px', fontWeight: 700, color: '#6B5E55' }}>Receipt Document</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  onClick={handleRotate}
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    color: '#2D241E',
                    background: '#FFFFFF',
                    border: '1px solid #E2D9CD',
                    borderRadius: '6px',
                    padding: '4px 8px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    cursor: 'pointer',
                  }}
                  title="Rotate 90 degrees clockwise"
                >
                  <RotateCw size={12} /> Rotate 90°
                </button>
                {form.imageUrl && (
                  <a
                    href={form.imageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      fontSize: '11px',
                      fontWeight: 700,
                      color: '#7A222B',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      textDecoration: 'none',
                    }}
                  >
                    <ExternalLink size={12} /> Open Full Size
                  </a>
                )}
              </div>
            </div>

            {form.imageUrl ? (
              <div
                style={{
                  width: '100%',
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: '#FFFFFF',
                  borderRadius: '8px',
                  padding: '8px',
                  border: '1px solid #EFE8DE',
                  minHeight: '380px',
                  overflow: 'hidden',
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={form.imageUrl}
                  alt={form.payee || 'Receipt Image'}
                  className={styles.modalImage}
                  style={{
                    transform: `rotate(${rotation}deg)`,
                    transition: 'transform 0.2s ease',
                  }}
                  onError={(e) => {
                    const target = e.currentTarget;
                    if (target.src.includes('/uploads/') && !target.src.includes('/api/uploads/')) {
                      target.src = target.src.replace('/uploads/', '/api/uploads/');
                    }
                  }}
                />
              </div>
            ) : (
              <div
                style={{
                  width: '100%',
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: '#FFFFFF',
                  borderRadius: '8px',
                  padding: '32px 16px',
                  border: '1px dashed #D1C7BD',
                  color: '#8C8075',
                  textAlign: 'center',
                  minHeight: '380px',
                }}
              >
                <Camera size={32} color="#8C8075" />
                <div style={{ fontSize: '13px', marginTop: '6px' }}>No image preview</div>
              </div>
            )}
          </div>

          {/* Block 2: Editable Fields Form */}
          <div className={styles.modalFormBlock}>
            {/* Transaction Type */}
            <div>
              <label className={styles.formLabel}>Transaction Type</label>
              <div
                style={{
                  display: 'flex',
                  borderRadius: '8px',
                  border: '1px solid #D1C7BD',
                  padding: '3px',
                  background: '#F8F5EE',
                  gap: '4px',
                }}
              >
                <button
                  type="button"
                  onClick={() => handleFieldChange('type', 'EXPENSE')}
                  style={{
                    flex: 1,
                    padding: '8px 12px',
                    borderRadius: '6px',
                    border: 'none',
                    fontWeight: 700,
                    fontSize: '12px',
                    cursor: 'pointer',
                    background: !isIncome ? '#7A222B' : 'transparent',
                    color: !isIncome ? '#FFFFFF' : '#6B5E55',
                    transition: 'all 0.15s ease',
                  }}
                >
                  Expense (−)
                </button>
                <button
                  type="button"
                  onClick={() => handleFieldChange('type', 'INCOME')}
                  style={{
                    flex: 1,
                    padding: '8px 12px',
                    borderRadius: '6px',
                    border: 'none',
                    fontWeight: 700,
                    fontSize: '12px',
                    cursor: 'pointer',
                    background: isIncome ? '#0D9488' : 'transparent',
                    color: isIncome ? '#FFFFFF' : '#6B5E55',
                    transition: 'all 0.15s ease',
                  }}
                >
                  Income (+)
                </button>
              </div>
            </div>

            {/* Vendor / Payee */}
            <div>
              <label className={styles.formLabel}>Vendor / Payee Name</label>
              <input
                type="text"
                className={styles.formInput}
                value={form.payee || ''}
                onChange={(e) => handleFieldChange('payee', e.target.value)}
                placeholder="e.g. THE BEAN EMBASSY"
              />
            </div>

            {/* Date & Receipt # */}
            <div className={styles.formRow}>
              <div>
                <label className={styles.formLabel}>Date</label>
                <input
                  type="date"
                  className={styles.formInput}
                  value={toIsoDate(form.date)}
                  onChange={(e) => handleFieldChange('date', e.target.value)}
                />
              </div>
              <div>
                <label className={styles.formLabel}>Receipt / Invoice #</label>
                <input
                  type="text"
                  className={styles.formInput}
                  value={form.receiptNo || ''}
                  onChange={(e) => handleFieldChange('receiptNo', e.target.value)}
                  placeholder="e.g. INV-10492"
                />
              </div>
            </div>

            {/* Total Amount & Currency */}
            <div className={styles.formRow}>
              <div>
                <label className={styles.formLabel}>Total Amount</label>
                <input
                  type="number"
                  step="any"
                  className={styles.formInput}
                  value={form.total ?? ''}
                  onChange={(e) => handleFieldChange('total', e.target.value)}
                />
              </div>
              <div>
                <label className={styles.formLabel}>Currency</label>
                <select
                  className={styles.formInput}
                  value={form.currency || 'USD'}
                  onChange={(e) => handleFieldChange('currency', e.target.value)}
                >
                  <option value="USD">USD ($)</option>
                  <option value="KHR">KHR (៛)</option>
                </select>
              </div>
            </div>

            {/* Live Dual Currency Equivalent */}
            <div
              style={{
                fontSize: '11px',
                fontWeight: 600,
                color: '#8C8075',
                marginTop: '-6px',
                padding: '4px 8px',
                background: '#F8F5EE',
                borderRadius: '6px',
                border: '1px solid #EFE8DE',
              }}
            >
              {formattedConverted}
            </div>

            {/* VAT (10%) & Vendor TIN */}
            <div className={styles.formRow}>
              <div>
                <label className={styles.formLabel}>VAT (10%)</label>
                <input
                  type="number"
                  step="any"
                  className={styles.formInput}
                  value={form.vat ?? ''}
                  onChange={(e) => handleFieldChange('vat', e.target.value)}
                />
              </div>
              <div>
                <label className={styles.formLabel}>
                  <ShieldCheck size={12} color="#0D9488" style={{ display: 'inline', marginRight: '4px' }} />
                  Vendor TIN (GDT)
                </label>
                <input
                  type="text"
                  className={styles.formInput}
                  value={form.vendorTin || ''}
                  onChange={(e) => handleFieldChange('vendorTin', e.target.value)}
                  placeholder="e.g. E116-2200000771"
                />
              </div>
            </div>

            {/* Category & Department */}
            <div className={styles.formRow}>
              <div>
                <label className={styles.formLabel}>Category</label>
                <select
                  className={styles.formInput}
                  value={form.category || ''}
                  onChange={(e) => handleFieldChange('category', e.target.value)}
                >
                  {allCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={styles.formLabel}>Department</label>
                <select
                  className={styles.formInput}
                  value={form.department || ''}
                  onChange={(e) => handleFieldChange('department', e.target.value)}
                >
                  {allDepartments.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Line Items Breakdown: Items, Qty, Unit Price, Amount */}
            <div style={{ marginTop: '10px' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '6px',
                }}
              >
                <label className={styles.formLabel} style={{ marginBottom: 0 }}>
                  Line Items & Quantities
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {onSplit && form.items && form.items.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onSplit(form.id)}
                      style={{
                        background: '#7A222B',
                        color: '#FFFFFF',
                        border: 'none',
                        borderRadius: '6px',
                        padding: '3px 8px',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                      }}
                      title="Split this multi-item receipt into separate individual receipts"
                    >
                      <Split size={11} /> Split ({form.items.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleAddItem}
                    style={{
                      background: '#F0ECE4',
                      border: '1px solid #D1C7BD',
                      color: '#4B3F38',
                      borderRadius: '6px',
                      padding: '3px 8px',
                      fontSize: '11px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    <Plus size={11} /> Add Item
                  </button>
                </div>
              </div>

              <div
                style={{
                  border: '1.5px solid #EFE8DE',
                  borderRadius: '8px',
                  overflow: 'hidden',
                  background: '#FFFFFF',
                }}
              >
                <div style={{ overflowX: 'auto', maxHeight: '190px' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                    <thead>
                      <tr style={{ background: '#F8F5EE', color: '#6B5E55', borderBottom: '1px solid #EFE8DE' }}>
                        <th style={{ padding: '6px 10px', textAlign: 'left', fontWeight: 600 }}>Item Description</th>
                        <th style={{ padding: '6px 8px', textAlign: 'center', fontWeight: 600, width: '64px' }}>Qty</th>
                        <th style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 600, width: '85px' }}>Price</th>
                        <th style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 600, width: '90px' }}>Amount</th>
                        <th style={{ padding: '6px 6px', textAlign: 'center', width: '30px' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {(form.items || []).map((it, idx) => (
                        <tr key={idx} style={{ borderBottom: '1px solid #F4EFE6' }}>
                          <td style={{ padding: '4px 8px' }}>
                            <input
                              type="text"
                              value={it.name || ''}
                              onChange={(e) => handleItemChange(idx, 'name', e.target.value)}
                              placeholder="e.g. ICE-LATTE"
                              style={{
                                width: '100%',
                                padding: '5px 8px',
                                border: '1px solid #E5DFD7',
                                borderRadius: '5px',
                                fontSize: '12px',
                                color: '#1F1916',
                                background: '#FCFAF7',
                                outline: 'none',
                                boxSizing: 'border-box',
                              }}
                            />
                          </td>
                          <td style={{ padding: '4px 6px', textAlign: 'center' }}>
                            <input
                              type="number"
                              min="1"
                              step="any"
                              value={it.qty ?? ''}
                              onChange={(e) => handleItemChange(idx, 'qty', e.target.value)}
                              placeholder="1"
                              style={{
                                width: '100%',
                                padding: '5px 4px',
                                textAlign: 'center',
                                border: '1px solid #E5DFD7',
                                borderRadius: '5px',
                                fontSize: '12px',
                                color: '#1F1916',
                                background: '#FCFAF7',
                                outline: 'none',
                                boxSizing: 'border-box',
                              }}
                            />
                          </td>
                          <td style={{ padding: '4px 6px', textAlign: 'right' }}>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              value={it.unitPrice ?? ''}
                              onChange={(e) => handleItemChange(idx, 'unitPrice', e.target.value)}
                              placeholder="0.00"
                              style={{
                                width: '100%',
                                padding: '5px 6px',
                                textAlign: 'right',
                                border: '1px solid #E5DFD7',
                                borderRadius: '5px',
                                fontSize: '12px',
                                color: '#1F1916',
                                background: '#FCFAF7',
                                outline: 'none',
                                boxSizing: 'border-box',
                              }}
                            />
                          </td>
                          <td style={{ padding: '4px 6px', textAlign: 'right' }}>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              value={it.total ?? ''}
                              onChange={(e) => handleItemChange(idx, 'total', e.target.value)}
                              placeholder="0.00"
                              style={{
                                width: '100%',
                                padding: '5px 6px',
                                textAlign: 'right',
                                border: '1px solid #E5DFD7',
                                borderRadius: '5px',
                                fontSize: '12px',
                                fontWeight: 700,
                                color: '#1F1916',
                                background: '#FCFAF7',
                                outline: 'none',
                                boxSizing: 'border-box',
                              }}
                            />
                          </td>
                          <td style={{ padding: '4px 4px', textAlign: 'center' }}>
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(idx)}
                              title="Remove line item"
                              style={{
                                background: 'transparent',
                                border: 'none',
                                color: '#A89F91',
                                cursor: 'pointer',
                                padding: '3px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                borderRadius: '4px',
                              }}
                              onMouseEnter={(e) => (e.currentTarget.style.color = '#C5221F')}
                              onMouseLeave={(e) => (e.currentTarget.style.color = '#A89F91')}
                            >
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Subtotal & Action Footer */}
                <div
                  style={{
                    background: '#F8F5EE',
                    padding: '6px 12px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: '11px',
                    color: '#6B5E55',
                    borderTop: '1px solid #EFE8DE',
                  }}
                >
                  <button
                    type="button"
                    onClick={handleAddItem}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#7A222B',
                      fontSize: '11px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: 0,
                    }}
                  >
                    <Plus size={12} /> Add another line item
                  </button>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span>
                      Items Total:{' '}
                      <strong style={{ color: '#1F1916' }}>
                        {form.currency === 'USD' ? `$${itemsSum.toFixed(2)}` : `${Math.round(itemsSum).toLocaleString()} ៛`}
                      </strong>
                    </span>
                    {itemsSum > 0 && Math.abs(itemsSum - Number(form.total)) > 0.01 && (
                      <button
                        type="button"
                        onClick={() => handleFieldChange('total', parseFloat(itemsSum.toFixed(2)))}
                        style={{
                          background: '#EFE8DE',
                          border: 'none',
                          borderRadius: '4px',
                          color: '#7A222B',
                          padding: '2px 6px',
                          fontSize: '10px',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                        title="Update receipt Total Amount to match the sum of item amounts"
                      >
                        Apply to Total
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Description: what the receipt was for. Used in the GDT report when there are no items. */}
            <div style={{ marginTop: '8px' }}>
              <label className={styles.formLabel}>Description (Optional)</label>
              <input
                type="text"
                className={styles.formInput}
                value={form.description || ''}
                onChange={(e) => handleFieldChange('description', e.target.value)}
                placeholder="What was this for? e.g. Office electricity, October"
                maxLength={300}
              />
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className={styles.modalFooter} style={{ justifyContent: 'space-between' }}>
          <button
            type="button"
            onClick={() => onDelete(form.id)}
            style={{
              background: '#FCE8E6',
              border: '1px solid #F7C5C0',
              color: '#C5221F',
              padding: '9px 14px',
              borderRadius: '8px',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <Trash2 size={14} /> Remove Receipt
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                background: '#FFFFFF',
                border: '1px solid #D1C7BD',
                color: '#6B5E55',
                padding: '9px 16px',
                borderRadius: '8px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              style={{
                background: '#137333',
                border: 'none',
                color: '#FFFFFF',
                padding: '9px 18px',
                borderRadius: '8px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                boxShadow: '0 2px 6px rgba(19, 115, 51, 0.25)',
              }}
            >
              <Check size={14} /> Done Reviewing
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ScanContent() {
  const router = useRouter();
  const { currentUser } = useCurrentUser();
  const { workspaceSettings } = useWorkspaceInfo();
  const fetchLiveReceipts = useRefreshReceipts();
  const { setSettingsNotice } = useUI();
  const { handleTriggerCamera, fileInputRef, mobileCameraInputRef, webcamHandoff, clearWebcamHandoff } = useCamera();

  const exchangeRate = workspaceSettings.exchangeRate || 4100;
  const isUsd = workspaceSettings.baseCurrency === 'USD';

  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [scanStepText, setScanStepText] = useState<string>('');
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Staged Cards
  const [stagedCards, setStagedCards] = useState<StagedScanCard[]>([]);
  const [activeCardForModal, setActiveCardForModal] = useState<StagedScanCard | null>(null);

  // Monthly receipt limit from the workspace plan
  const { usage, refresh: refreshUsage } = usePlanUsage();
  const [limitMessage, setLimitMessage] = useState<string>('');
  const left = receiptsLeft(usage);
  const lowWarning =
    usage && usage.receiptsLimit !== null && left !== null && left > 0 && left <= Math.max(1, Math.ceil(usage.receiptsLimit * 0.2));

  const clearFileInputs = () => {
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (mobileCameraInputRef.current) mobileCameraInputRef.current.value = '';
  };

  // Process files through real OCR backend /api/scan
  const processFiles = async (files: File[]) => {
    if (!files || files.length === 0) return;

    // Already at the limit: don't upload anything (the backend would refuse anyway).
    if (usage && left === 0) {
      setLimitMessage(
        `You've used all ${usage.receiptsLimit} receipts on the ${usage.planName} plan this month. ` +
          `Upgrade your plan, or scanning resumes on ${formatResetDate(usage.resetsOn)}.`
      );
      clearFileInputs();
      return;
    }

    setLimitMessage('');
    setIsScanning(true);

    const total = files.length;
    const newItems: StagedScanCard[] = [];
    let stoppedAt = -1;
    let stopMessage = '';

    for (let i = 0; i < total; i++) {
      const file = files[i];
      setScanStepText(total > 1 ? `Analyzing ${i + 1} of ${total}...` : 'Analyzing receipt...');

      try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('categories', JSON.stringify(workspaceSettings.expenseCodes));
        formData.append('departments', JSON.stringify(workspaceSettings.departments));

        const apiRes = await fetch('/api/scan', {
          method: 'POST',
          body: formData,
        });

        const data = await apiRes.json();
        if (!apiRes.ok && data.limitReached) {
          // Plan limit hit mid-batch: stop here instead of making empty cards.
          stoppedAt = i;
          stopMessage = data.error || 'You have reached your monthly receipt limit.';
          break;
        }
        if (apiRes.status === 429) {
          // Scanning too fast (rate limit): stop the batch; nothing was saved for this file.
          const wait = Number(data.retryAfter) || 60;
          const waitText = wait < 60 ? `${wait} seconds` : `${Math.ceil(wait / 60)} minute${wait >= 120 ? 's' : ''}`;
          stoppedAt = i;
          stopMessage = `You're scanning too fast. Please wait ${waitText}, then scan the rest.`;
          break;
        }
        const ext = apiRes.ok && data.success ? data.extracted || data.data || {} : {};

        const itemsList: ReceiptLineItem[] = Array.isArray(ext.items)
          ? ext.items
              .map((it: any) => {
                const q = parseFloat(String(it.qty || 1)) || 1;
                const up = it.unitPrice != null ? parseFloat(String(it.unitPrice)) : null;
                const tot =
                  it.total != null
                    ? parseFloat(String(it.total))
                    : up != null
                    ? parseFloat((up * q).toFixed(2))
                    : null;
                const cleanUp = up != null ? up : tot != null && q > 0 ? parseFloat((tot / q).toFixed(2)) : null;
                return {
                  name: String(it.name || '').trim(),
                  qty: q,
                  unitPrice: cleanUp,
                  total: tot,
                };
              })
              .filter((it: ReceiptLineItem) => it.name)
          : [];
        // The printed grand total wins; the items only fill in when no total was read.
        const itemsSum = itemsList.reduce((acc, it) => acc + (it.total || 0), 0);
        const printedTotal = Number(ext.total || ext.total_amount || 0);
        const finalReceiptTotal = printedTotal > 0 ? printedTotal : itemsSum;

        const staged: StagedScanCard = {
          id: `staged-${Date.now()}-${i}-${Math.random().toString(36).substring(2, 7)}`,
          imageUrl: ext.imageUrl || data.imageUrl || URL.createObjectURL(file),
          payee: ext.vendor || ext.merchant_name || `Scanned Vendor ${stagedCards.length + i + 1}`,
          receiptNo: ext.receiptNo || ext.invoice_number || '', // never invent a number
          date: toIsoDate(ext.date) || new Date().toISOString().split('T')[0],
          total: finalReceiptTotal,
          currency: ext.currency === 'USD' ? 'USD' : 'KHR',
          vat: Number(ext.vat || ext.vat_amount || 0),
          vendorTin: ext.vendorTin && ext.vendorTin !== '—' ? ext.vendorTin : ext.tax_id || '',
          category: ext.category || (workspaceSettings.expenseCodes[0] || 'Meals'),
          department: ext.department || currentUser?.department || (workspaceSettings.departments[0] || 'General'),
          description: '', // the user types this; items are kept separately
          type: 'EXPENSE',
          isReviewed: false,
          qty: ext.totalQty || (itemsList.length > 0 ? itemsList.reduce((acc: number, it: any) => acc + (Number(it.qty) || 1), 0) : 1),
          items: itemsList,
          warning: ext.warning || undefined,
        };
        newItems.push(staged);
      } catch (err: any) {
        console.warn(`Extraction error on ${file.name}:`, err);
        newItems.push({
          id: `staged-${Date.now()}-${i}-${Math.random().toString(36).substring(2, 7)}`,
          imageUrl: URL.createObjectURL(file),
          payee: `Receipt ${stagedCards.length + i + 1}`,
          receiptNo: '',
          date: new Date().toISOString().split('T')[0],
          total: 0,
          currency: 'USD',
          vat: 0,
          vendorTin: '',
          category: workspaceSettings.expenseCodes[0] || 'Meals',
          department: currentUser?.department || workspaceSettings.departments[0] || 'General',
          description: '',
          type: 'EXPENSE',
          isReviewed: false,
        });
      }
    }

    setStagedCards((prev) => [...prev, ...newItems]);
    setIsScanning(false);
    setScanStepText('');

    if (stoppedAt >= 0) {
      setLimitMessage(
        total > 1 ? `Scanned ${stoppedAt} of ${total} receipts. ${stopMessage}` : stopMessage
      );
    }
    refreshUsage();
    clearFileInputs();
  };

  // Desktop webcam: photos arrive here when "Scan" is pressed in the camera pop-up,
  // and go through the same scanning as uploaded files.
  useEffect(() => {
    if (webcamHandoff.length === 0 || isScanning) return;
    const files = webcamHandoff;
    clearWebcamHandoff();
    processFiles(files);
    // Re-runs when a scan in progress finishes, so photos are never left waiting.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webcamHandoff, isScanning]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      processFiles(files);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const files = Array.from(e.dataTransfer.files || []).filter((f) => f.type.startsWith('image/'));
    if (files.length > 0) {
      processFiles(files);
    }
  };

  const handleUpdateCard = (updated: StagedScanCard) => {
    setStagedCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    setActiveCardForModal(null);
  };

  const handleDeleteCard = (id: string) => {
    setStagedCards((prev) => prev.filter((c) => c.id !== id));
    if (activeCardForModal?.id === id) {
      setActiveCardForModal(null);
    }
  };

  // Split a multi-item receipt into separate individual receipts
  const handleSplitCard = (cardId: string) => {
    setStagedCards((prev) => {
      const target = prev.find((c) => c.id === cardId);
      if (!target || !target.items || target.items.length <= 1) return prev;

      const newEntries: StagedScanCard[] = target.items.map((it, idx) => {
        const itemTotal =
          it.total != null && it.total > 0
            ? Number(it.total)
            : it.unitPrice != null && it.unitPrice > 0
            ? Number(it.unitPrice) * (Number(it.qty) || 1)
            : Number(target.total) / target.items!.length;
        const ratio = target.total > 0 ? itemTotal / Number(target.total) : 1 / target.items!.length;
        const itemVat = target.vat > 0 ? Number(target.vat) * ratio : 0;

        return {
          id: `staged-split-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
          imageUrl: target.imageUrl,
          payee: target.payee,
          receiptNo: target.receiptNo || '',
          date: target.date,
          total: Number(itemTotal.toFixed(2)),
          currency: target.currency,
          vat: Number(itemVat.toFixed(2)),
          vendorTin: target.vendorTin,
          category: target.category,
          department: target.department,
          description: target.description || '',
          qty: it.qty || 1,
          type: target.type,
          isReviewed: true,
          items: [it],
        };
      });

      const idx = prev.findIndex((c) => c.id === cardId);
      const copy = [...prev];
      copy.splice(idx, 1, ...newEntries);
      return copy;
    });

    setActiveCardForModal(null);
  };

  // Submit all staged cards to real backend database as PENDING claims
  const handleSubmitAll = async () => {
    if (stagedCards.length === 0 || isSubmitting) return;
    setIsSubmitting(true);

    try {
      const payload = stagedCards.map((c) => ({
        date: toIsoDate(c.date) || c.date || new Date().toISOString().split('T')[0],
        receiptNo: c.receiptNo || '—',
        payee: c.payee || 'Unknown Vendor',
        vendorTin: c.vendorTin || '—',
        description: (c.description || '').trim() || null,
        department: c.department || currentUser?.department || 'General',
        type: c.type === 'INCOME' ? 'INCOME' : 'EXPENSE',
        expenseCode: c.category || 'General',
        currency: c.currency,
        total: parseFloat(String(c.total)) || 0,
        vat: parseFloat(String(c.vat)) || 0,
        imageUrl: c.imageUrl,
        status: 'PENDING',
        qty: c.qty || 1,
        items: c.items || [],
        rawExtractedJson: c.items && c.items.length > 0 ? JSON.stringify({ items: c.items, qty: c.qty }) : null,
      }));

      const res = await fetch('/api/receipts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ receipts: payload }),
      });

      const data = await res.json();
      if (data.success) {
        await fetchLiveReceipts();
        setStagedCards([]);
        setSettingsNotice(`Successfully submitted ${payload.length} receipt${payload.length > 1 ? 's' : ''} to Approvals Queue!`);
        router.push('/approvals');
      } else {
        alert(data.error || 'Failed to submit receipts');
      }
    } catch (err: any) {
      console.error('Submit batch error:', err);
      alert('Error submitting receipts: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Calculations for Expense vs Income summary
  let totalExpenseUsd = 0;
  let totalExpenseKhr = 0;
  let totalIncomeUsd = 0;
  let totalIncomeKhr = 0;

  stagedCards.forEach((c) => {
    const val = Number(c.total) || 0;
    if (c.type === 'INCOME') {
      if (c.currency === 'USD') {
        totalIncomeUsd += val;
        totalIncomeKhr += val * exchangeRate;
      } else {
        totalIncomeKhr += val;
        totalIncomeUsd += val / exchangeRate;
      }
    } else {
      if (c.currency === 'USD') {
        totalExpenseUsd += val;
        totalExpenseKhr += val * exchangeRate;
      } else {
        totalExpenseKhr += val;
        totalExpenseUsd += val / exchangeRate;
      }
    }
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Hidden File & Camera Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,application/pdf"
        multiple
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />
      <input
        ref={mobileCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      {/* Top Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 800, margin: '0 0 6px 0', color: '#1F1916' }}>
            {stagedCards.length > 0
              ? `Review Staged Receipts (${stagedCards.length})`
              : 'Scan & Upload Receipts'}
          </h1>
          <p style={{ margin: 0, color: '#6B5E55', fontSize: '14px' }}>
            {stagedCards.length > 0
              ? 'Click any receipt card to inspect the image and edit details before submitting all for approval.'
              : 'Upload batches of receipt photos, KHQR payment screenshots, or invoices for instant OCR extraction.'}
          </p>
        </div>
      </div>

      {limitMessage && (
        <div className={pageStyles.onboardingError} role="alert">
          <AlertTriangle size={16} />
          <span>
            {limitMessage} Contact <a href="mailto:support@komnottra.org">support@komnottra.org</a> to upgrade.
          </span>
        </div>
      )}
      {!limitMessage && lowWarning && usage && (
        <div className={pageStyles.reportsWarning} role="status" style={{ marginBottom: 0 }}>
          <AlertTriangle size={18} />
          <span>
            <b>{left} receipt{left === 1 ? '' : 's'} left this month</b> on the {usage.planName} plan. It resets on{' '}
            {formatResetDate(usage.resetsOn)}.
          </span>
        </div>
      )}

      {/* Centered Action Buttons when cards are staged */}
      {stagedCards.length > 0 && (
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '12px', margin: '4px 0 8px 0' }}>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            style={{
              background: '#FFFFFF',
              border: '1px solid #D1C7BD',
              color: '#1F1916',
              padding: '9px 18px',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
            }}
          >
            <Upload size={15} /> Upload More
          </button>
          <button
            type="button"
            onClick={handleTriggerCamera}
            style={{
              background: '#FFFFFF',
              border: '1px solid #D1C7BD',
              color: '#1F1916',
              padding: '9px 18px',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
            }}
          >
            <Camera size={15} /> Capture Photo
          </button>
        </div>
      )}

      {/* Extraction In-Progress Banner */}
      {isScanning && (
        <div
          style={{
            background: '#FEF3C7',
            border: '1px solid #FCD34D',
            padding: '16px 20px',
            borderRadius: '12px',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            color: '#92400E',
            fontWeight: 700,
            fontSize: '14px',
          }}
        >
          <Loader2 size={20} className={styles.spinning} />
          <span>{scanStepText || 'Processing receipt images with AI OCR...'}</span>
        </div>
      )}

      {/* Initial Upload Options (Shown when tray is empty) */}
      {stagedCards.length === 0 && !isScanning && (
        <div className={styles.scanActionsGrid}>
          {/* Option 1: File / Gallery Upload */}
          <div
            className={`${styles.scanOptionCard} ${styles.scanOptionCardUpload} ${isDragOver ? styles.scanOptionCardDragOver : ''}`}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDrop}
          >
            <div className={`${styles.scanOptionIconWrapper} ${styles.scanOptionIconUpload}`}>
              <Upload size={32} />
            </div>
            <div className={styles.scanOptionTitle}>Upload Receipt Files</div>
            <div className={styles.scanOptionDesc}>
              Select multiple receipt photos, KHQR screenshots, or PDF invoices. Drag &amp; drop supported.
            </div>
          </div>

          {/* Option 2: Camera Capture */}
          <div className={styles.scanOptionCard} onClick={handleTriggerCamera}>
            <div className={`${styles.scanOptionIconWrapper} ${styles.scanOptionIconCapture}`}>
              <Camera size={32} />
            </div>
            <div className={styles.scanOptionTitle}>Capture with Camera</div>
            <div className={styles.scanOptionDesc}>
              Open your camera or webcam to take clear snapshots directly into your queue.
            </div>
          </div>
        </div>
      )}

      {/* Staged Cards Grid */}
      {stagedCards.length > 0 && (
        <div className={styles.batchGrid}>
          {stagedCards.map((card, idx) => {
            const isCardIncome = card.type === 'INCOME';
            const cardTotalNum = Math.abs(card.total || 0);
            const cardIsUsd = card.currency === 'USD';
            const cardFormatted = cardIsUsd
              ? `${isCardIncome ? '+' : '−'}$${cardTotalNum.toFixed(2)}`
              : `${isCardIncome ? '+' : '−'}${Math.round(cardTotalNum).toLocaleString()} ៛`;

            const cardConverted = cardIsUsd
              ? `≈ ${Math.round(cardTotalNum * exchangeRate).toLocaleString()} ៛`
              : `≈ $${(cardTotalNum / exchangeRate).toFixed(2)}`;

            return (
              <div
                key={card.id}
                className={styles.batchCard}
                onClick={() => setActiveCardForModal(card)}
              >
                {/* Card Header Pills */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: '8px',
                  }}
                >
                  <span
                    style={{
                      fontSize: '10px',
                      fontWeight: 800,
                      padding: '2px 8px',
                      borderRadius: '4px',
                      background: isCardIncome ? '#CCFBF1' : '#FCE8E6',
                      color: isCardIncome ? '#0F766E' : '#991B1B',
                    }}
                  >
                    {isCardIncome ? 'INCOME' : 'EXPENSE'}
                  </span>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: 700,
                        padding: '2px 6px',
                        borderRadius: '4px',
                        background: card.isReviewed ? '#DCFCE7' : '#FEF3C7',
                        color: card.isReviewed ? '#166534' : '#92400E',
                      }}
                    >
                      {card.isReviewed ? 'Reviewed' : 'Click to review'}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteCard(card.id);
                      }}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: '#991B1B',
                        cursor: 'pointer',
                        padding: '2px',
                        display: 'flex',
                        alignItems: 'center',
                      }}
                      title="Remove card"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {/* Card Media Preview */}
                <div className={styles.batchCardImgWrapper}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={card.imageUrl}
                    alt={card.payee}
                    className={styles.batchCardImg}
                    style={card.rotation ? { transform: `rotate(${card.rotation}deg)` } : undefined}
                    onError={(e) => {
                      const target = e.currentTarget;
                      if (target.src.includes('/uploads/') && !target.src.includes('/api/uploads/')) {
                        target.src = target.src.replace('/uploads/', '/api/uploads/');
                      }
                    }}
                  />
                </div>

                {/* Card Metadata */}
                <div style={{ marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <div
                    style={{
                      fontSize: '14px',
                      fontWeight: 800,
                      color: '#1F1916',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {card.payee}
                  </div>
                  <div style={{ fontSize: '11px', color: '#8C8075' }}>
                    {toIsoDate(card.date) || card.date} · #{card.receiptNo || '—'}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px', marginTop: '6px' }}>
                    <span
                      style={{
                        fontSize: '17px',
                        fontWeight: 800,
                        color: isCardIncome ? '#0F766E' : '#991B1B',
                        letterSpacing: '-0.02em',
                      }}
                    >
                      {cardFormatted}
                    </span>
                    <span style={{ fontSize: '11px', color: '#8C8075', fontWeight: 600 }}>
                      ({cardConverted})
                    </span>
                  </div>

                  {/* VAT & TIN Badges */}
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' }}>
                    {card.vat > 0 && (
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: 700,
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background: '#F1F5F9',
                          color: '#475569',
                        }}
                      >
                        VAT 10%
                      </span>
                    )}
                    {card.vendorTin && card.vendorTin !== '—' && (
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: 700,
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background: '#CCFBF1',
                          color: '#0F766E',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '2px',
                        }}
                      >
                        <ShieldCheck size={10} /> TIN
                      </span>
                    )}
                    {card.items && card.items.length > 0 && (
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: 700,
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background: '#F8F5EE',
                          border: '1px solid #EFE8DE',
                          color: '#7A222B',
                        }}
                      >
                        {card.items.length} items (qty: {card.qty || card.items.reduce((s, it) => s + (Number(it.qty) || 1), 0)})
                      </span>
                    )}
                  </div>

                  {card.warning && !card.isReviewed && (
                    <div
                      role="note"
                      style={{
                        marginTop: '8px',
                        padding: '6px 8px',
                        borderRadius: '6px',
                        background: '#FEF3C7',
                        color: '#92400E',
                        fontSize: '11px',
                        fontWeight: 600,
                        lineHeight: 1.4,
                      }}
                    >
                      ⚠ {card.warning}
                    </div>
                  )}
                </div>

                {/* Inspect Footer Link */}
                <div
                  style={{
                    marginTop: '10px',
                    paddingTop: '8px',
                    borderTop: '1px solid #EFE8DE',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: '11px',
                    fontWeight: 700,
                    color: '#7A222B',
                  }}
                >
                  <span>Inspect &amp; Edit Details</span>
                  <ChevronRight size={13} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Batch Summary Bar at Bottom */}
      {stagedCards.length > 0 && (
        <div
          style={{
            position: 'sticky',
            bottom: '16px',
            background: '#FFFFFF',
            borderRadius: '14px',
            border: '1px solid #EFE8DE',
            padding: '16px 20px',
            boxShadow: '0 8px 24px rgba(0,0,0,0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '16px',
            zIndex: 10,
          }}
        >
          {/* Summary Breakdown (Total Expenses vs Total Income) */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '24px', flexWrap: 'wrap' }}>
            {/* Expenses */}
            <div>
              <div style={{ fontSize: '11px', fontWeight: 800, color: '#991B1B', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Total Expenses ({stagedCards.filter((c) => c.type !== 'INCOME').length})
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px', marginTop: '2px' }}>
                <span style={{ fontSize: '20px', fontWeight: 800, color: '#991B1B', letterSpacing: '-0.02em' }}>
                  {isUsd
                    ? `−$${totalExpenseUsd.toFixed(2)}`
                    : `−${Math.round(totalExpenseKhr).toLocaleString()} ៛`}
                </span>
                <span style={{ fontSize: '11px', color: '#8C8075', fontWeight: 600 }}>
                  ({isUsd ? `≈ ${Math.round(totalExpenseKhr).toLocaleString()} ៛` : `≈ $${totalExpenseUsd.toFixed(2)}`})
                </span>
              </div>
            </div>

            {/* Income (if any) */}
            {totalIncomeUsd > 0 && (
              <div style={{ borderLeft: '1px solid #EFE8DE', paddingLeft: '20px' }}>
                <div style={{ fontSize: '11px', fontWeight: 800, color: '#0F766E', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Total Income ({stagedCards.filter((c) => c.type === 'INCOME').length})
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px', marginTop: '2px' }}>
                  <span style={{ fontSize: '20px', fontWeight: 800, color: '#0F766E', letterSpacing: '-0.02em' }}>
                    {isUsd
                      ? `+$${totalIncomeUsd.toFixed(2)}`
                      : `+${Math.round(totalIncomeKhr).toLocaleString()} ៛`}
                  </span>
                  <span style={{ fontSize: '11px', color: '#8C8075', fontWeight: 600 }}>
                    ({isUsd ? `≈ ${Math.round(totalIncomeKhr).toLocaleString()} ៛` : `≈ $${totalIncomeUsd.toFixed(2)}`})
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Submit Actions */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              onClick={() => setStagedCards([])}
              disabled={isSubmitting}
              style={{
                background: '#F8F5EE',
                border: '1px solid #E2D9CD',
                color: '#6B5E55',
                padding: '10px 16px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Clear All
            </button>
            <button
              type="button"
              onClick={handleSubmitAll}
              disabled={isSubmitting}
              style={{
                background: '#15803D',
                border: 'none',
                color: '#FFFFFF',
                padding: '10px 22px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 700,
                cursor: isSubmitting ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                boxShadow: '0 2px 8px rgba(21, 128, 61, 0.3)',
              }}
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={16} className={styles.spinning} /> Submitting...
                </>
              ) : (
                <>
                  <CheckCircle2 size={16} /> Submit All ({stagedCards.length}) for Approval →
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* 2-Block Inspection Modal */}
      {activeCardForModal && (
        <StagedCardEditModal
          item={activeCardForModal}
          categories={workspaceSettings.expenseCodes}
          departments={workspaceSettings.departments}
          exchangeRate={exchangeRate}
          onSave={handleUpdateCard}
          onDelete={handleDeleteCard}
          onSplit={handleSplitCard}
          onClose={() => setActiveCardForModal(null)}
        />
      )}
    </div>
  );
}

export default function ScanPage() {
  return (
    <Suspense fallback={<div style={{ padding: '32px', textAlign: 'center' }}>Loading scanner...</div>}>
      <ScanContent />
    </Suspense>
  );
}
