'use client';

import React, { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Camera,
  Upload,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownLeft,
  ShieldCheck,
  RefreshCw,
  RotateCw,
  Trash2,
  ChevronRight,
  ExternalLink,
  Plus,
  X,
  Check,
  Split,
} from 'lucide-react';
import { useDemo } from '@/context/DemoContext';
import { ReceiptData, ReceiptLineItem } from '@/types';
import { toIsoDate } from '@/lib/dateUtils';
import styles from '../demo.module.css';

export interface StagedDemoReceipt {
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
  note?: string;
  rotation?: number;
}

export function parseItemsFromDescription(desc: string): ReceiptLineItem[] {
  if (!desc || !desc.trim()) return [];
  const chunks = desc.split(/[,;\n|]+/).map((s) => s.trim()).filter(Boolean);
  const items: ReceiptLineItem[] = [];

  for (const chunk of chunks) {
    let name = chunk;
    let qty = 1;
    let unitPrice: number | null = null;
    let lineTotal: number | null = null;

    const prefixMatch = chunk.match(/^(\d+(?:\.\d+)?)\s*x\s*(.+)$/i);
    const suffixParenMatch = chunk.match(/^(.+?)\s*\(\s*x?\s*(\d+(?:\.\d+)?)(?:\s*[-@:]\s*[\$៛]?\s*(\d+(?:\.\d+)?))?\s*\)$/i);
    const suffixXMatch = chunk.match(/^(.+?)\s+x\s*(\d+(?:\.\d+)?)$/i);

    if (prefixMatch) {
      qty = parseFloat(prefixMatch[1]) || 1;
      name = prefixMatch[2].trim();
    } else if (suffixParenMatch) {
      name = suffixParenMatch[1].trim();
      qty = parseFloat(suffixParenMatch[2]) || 1;
      if (suffixParenMatch[3]) {
        lineTotal = parseFloat(suffixParenMatch[3]);
      }
    } else if (suffixXMatch) {
      name = suffixXMatch[1].trim();
      qty = parseFloat(suffixXMatch[2]) || 1;
    }

    const priceMatch = name.match(/[\$៛]\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*[\$៛]/);
    if (priceMatch) {
      const p = parseFloat(priceMatch[1] || priceMatch[2]);
      if (p && !isNaN(p)) {
        lineTotal = p;
        name = name.replace(/[\$៛]\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*[\$៛]/, '').trim();
      }
    }

    if (lineTotal != null && unitPrice == null && qty > 0) {
      unitPrice = parseFloat((lineTotal / qty).toFixed(2));
    } else if (unitPrice != null && lineTotal == null && qty > 0) {
      lineTotal = parseFloat((unitPrice * qty).toFixed(2));
    }

    const cleanName = name.replace(/^[-@:\s]+|[-@:\s]+$/g, '').trim();
    if (cleanName) {
      items.push({
        name: cleanName,
        qty,
        unitPrice,
        total: lineTotal,
      });
    }
  }

  return items;
}

function StagedReceiptEditModal({
  item,
  categories,
  departments,
  exchangeRate,
  onSave,
  onDelete,
  onSplit,
  onClose,
}: {
  item: StagedDemoReceipt;
  categories: string[];
  departments: string[];
  exchangeRate: number;
  onSave: (updated: StagedDemoReceipt) => void;
  onDelete: (id: string) => void;
  onSplit?: (id: string) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState<StagedDemoReceipt>(() => {
    let initialItems = item.items && item.items.length > 0 ? [...item.items] : [];
    if (initialItems.length === 0 && item.description) {
      initialItems = parseItemsFromDescription(item.description);
    }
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

  const handleFieldChange = (field: keyof StagedDemoReceipt, value: any) => {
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

      const nonBlank = updated.filter((it) => it.name && it.name.trim());
      const newDesc = nonBlank.length > 0
        ? nonBlank.map((it) => `${it.name.trim()} (x${it.qty || 1})`).join(', ')
        : prev.description;
      const newTotalQty = updated.reduce((sum, it) => sum + (parseFloat(String(it.qty)) || 1), 0);

      return {
        ...prev,
        items: updated,
        description: newDesc,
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
      const nonBlank = safeItems.filter((it) => it.name && it.name.trim());
      const newDesc = nonBlank.length > 0
        ? nonBlank.map((it) => `${it.name.trim()} (x${it.qty || 1})`).join(', ')
        : '';
      const newTotalQty = safeItems.reduce((sum, it) => sum + (parseFloat(String(it.qty)) || 1), 0);
      return {
        ...prev,
        items: safeItems,
        description: newDesc,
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
    const newDesc = cleanItems.length > 0
      ? cleanItems
          .map(
            (it) =>
              `${it.name.trim()} (x${it.qty || 1}${it.total != null ? ` - $${Number(it.total).toFixed(2)}` : ''})`
          )
          .join(', ')
      : (form.description || '');

    onSave({
      ...form,
      total: totalNum,
      vat: vatNum,
      qty: qtyVal,
      description: newDesc,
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

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div className={styles.modalContainer} onClick={(e) => e.stopPropagation()}>
        {/* Modal Top Header */}
        <div className={styles.modalHeader}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 800,
                textTransform: 'uppercase',
                padding: '3px 10px',
                borderRadius: '6px',
                background: isIncome ? '#E6F4EA' : '#FCE8E6',
                color: isIncome ? '#0F766E' : '#7A222B',
              }}
            >
              {isIncome ? 'Income' : 'Expense'}
            </span>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 800,
                padding: '3px 10px',
                borderRadius: '6px',
                background: form.isReviewed ? '#E6F4EA' : '#FEF3C7',
                color: form.isReviewed ? '#137333' : '#B45309',
              }}
            >
              {form.isReviewed ? 'Reviewed ✓' : 'Draft'}
            </span>
            <div style={{ fontSize: '13px', color: '#6B5E55', fontWeight: 600 }}>
              Receipt #{form.receiptNo || '—'} · {form.date}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: '#F4EFE6',
              border: 'none',
              borderRadius: '50%',
              width: '34px',
              height: '34px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#1F1916',
            }}
            title="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body: Two Blocks (Left: Big Image, Right: Editable Form) */}
        <div className={styles.modalBody}>
          {/* Block 1: Large Receipt Image Preview */}
          <div className={styles.modalImageBlock}>
            <div
              style={{
                width: '100%',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '10px',
                padding: '0 4px',
              }}
            >
              <span style={{ fontSize: '12px', fontWeight: 700, color: '#8C8075' }}>
                Receipt Document
              </span>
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
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      background: '#FFFFFF',
                      padding: '4px 8px',
                      borderRadius: '6px',
                      border: '1px solid #E2D9CD',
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
                <img
                  src={form.imageUrl}
                  alt={form.payee || 'Receipt Image'}
                  className={styles.modalImage}
                  style={{
                    transform: `rotate(${rotation}deg)`,
                    transition: 'transform 0.2s ease',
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
            {/* Classification Toggle */}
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

            {/* Live conversion helper */}
            <div
              style={{
                fontSize: '11px',
                color: '#8C8075',
                marginTop: '-6px',
                background: '#FAF7F2',
                padding: '6px 10px',
                borderRadius: '6px',
                border: '1px solid #EFE8DE',
              }}
            >
              {form.currency === 'USD'
                ? `≈ ${((parseFloat(String(form.total)) || 0) * exchangeRate).toLocaleString()} ៛ (at rate 1 USD = ${exchangeRate.toLocaleString()} KHR)`
                : `≈ $${((parseFloat(String(form.total)) || 0) / exchangeRate).toFixed(2)} USD (at rate 1 USD = ${exchangeRate.toLocaleString()} KHR)`}
            </div>

            {/* VAT & Vendor TIN */}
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
                <label className={styles.formLabel} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <ShieldCheck size={13} color="#0D9488" /> Vendor TIN (GDT)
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

            {/* General Note / Memo */}
            <div style={{ marginTop: '8px' }}>
              <label className={styles.formLabel}>General Note / Memo (Optional)</label>
              <input
                type="text"
                className={styles.formInput}
                value={form.note || ''}
                onChange={(e) => handleFieldChange('note', e.target.value)}
                placeholder="Optional memo or description for internal audit..."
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

export default function DemoScanPage() {
  const router = useRouter();
  const { addReceipts, exchangeRate, categories, departments, baseCurrency } = useDemo();
  const isUsd = baseCurrency === 'USD';

  const uploadInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [scanStepText, setScanStepText] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  // Batch Staged Receipts State
  const [stagedReceipts, setStagedReceipts] = useState<StagedDemoReceipt[]>([]);
  const [activeEditReceipt, setActiveEditReceipt] = useState<StagedDemoReceipt | null>(null);

  // Process single or multiple files
  const processFiles = async (files: File[]) => {
    if (!files || files.length === 0) return;
    setIsScanning(true);
    setErrorMessage('');

    const total = files.length;
    const newItems: StagedDemoReceipt[] = [];

    for (let i = 0; i < total; i++) {
      const file = files[i];
      setScanStepText(total > 1 ? `Analyzing ${i + 1} of ${total}...` : 'Analyzing receipt...');

      try {
        const formData = new FormData();
        formData.append('file', file);

        const apiRes = await fetch('/api/scan', {
          method: 'POST',
          body: formData,
        });

        const data = await apiRes.json();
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
        const itemsSummary =
          itemsList.length > 0
            ? itemsList
                .map(
                  (it) =>
                    `${it.name} (x${it.qty}${it.total != null ? ` - $${Number(it.total).toFixed(2)}` : ''})`
                )
                .join(', ')
            : '';

        const itemsSum = itemsList.reduce((acc, it) => acc + (it.total || 0), 0);
        const finalReceiptTotal = itemsSum > 0 ? itemsSum : Number(ext.total || ext.total_amount || 0);

        const staged: StagedDemoReceipt = {
          id: `staged-${Date.now()}-${i}-${Math.random().toString(36).substring(2, 7)}`,
          imageUrl: ext.imageUrl || data.imageUrl || URL.createObjectURL(file),
          payee: ext.vendor || ext.merchant_name || `Scanned Merchant ${stagedReceipts.length + i + 1}`,
          receiptNo: ext.receiptNo || ext.invoice_number || `REC-${Math.floor(1000 + Math.random() * 9000)}`,
          date: toIsoDate(ext.date) || new Date().toISOString().split('T')[0],
          total: finalReceiptTotal,
          currency: ext.currency === 'USD' ? 'USD' : 'KHR',
          vat: Number(ext.vat || ext.vat_amount || 0),
          vendorTin: ext.vendorTin && ext.vendorTin !== '—' ? ext.vendorTin : ext.tax_id || '',
          category: ext.category || 'Meals',
          department: ext.department || 'Administration',
          description: itemsSummary || ext.note || 'Scanned receipt entry',
          type: 'EXPENSE',
          isReviewed: false,
          qty: ext.totalQty || (itemsList.length > 0 ? itemsList.reduce((acc: number, it: any) => acc + (Number(it.qty) || 1), 0) : 1),
          items: itemsList,
        };
        newItems.push(staged);
      } catch (err: any) {
        console.warn(`Extraction error on ${file.name}:`, err);
        // Fallback card with local preview so user doesn't lose photo
        newItems.push({
          id: `staged-${Date.now()}-${i}-${Math.random().toString(36).substring(2, 7)}`,
          imageUrl: URL.createObjectURL(file),
          payee: `Receipt ${stagedReceipts.length + i + 1}`,
          receiptNo: `REC-${Math.floor(1000 + Math.random() * 9000)}`,
          date: new Date().toISOString().split('T')[0],
          total: 0,
          currency: 'USD',
          vat: 0,
          vendorTin: '',
          category: 'Meals',
          department: 'Administration',
          description: 'Manual review required',
          type: 'EXPENSE',
          isReviewed: false,
        });
      }
    }

    setStagedReceipts((prev) => [...prev, ...newItems]);
    setIsScanning(false);
    setScanStepText('');

    if (uploadInputRef.current) uploadInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  };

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

  // Update a single staged receipt after 2-block modal edit
  const handleUpdateStagedReceipt = (updated: StagedDemoReceipt) => {
    setStagedReceipts((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    setActiveEditReceipt(null);
  };

  // Delete a single staged receipt
  const handleDeleteStagedReceipt = (id: string) => {
    setStagedReceipts((prev) => prev.filter((r) => r.id !== id));
    if (activeEditReceipt?.id === id) {
      setActiveEditReceipt(null);
    }
  };

  // Split a multi-item receipt into separate individual receipts
  const handleSplitReceipt = (receiptId: string) => {
    setStagedReceipts((prev) => {
      const target = prev.find((r) => r.id === receiptId);
      if (!target || !target.items || target.items.length <= 1) return prev;

      const newEntries: StagedDemoReceipt[] = target.items.map((it, idx) => {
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
          receiptNo: target.receiptNo ? `${target.receiptNo}` : `REC-${idx + 1}`,
          date: target.date,
          total: Number(itemTotal.toFixed(2)),
          currency: target.currency,
          vat: Number(itemVat.toFixed(2)),
          vendorTin: target.vendorTin,
          category: target.category,
          department: target.department,
          description: it.name,
          qty: it.qty || 1,
          type: target.type,
          isReviewed: true,
          items: [it],
        };
      });

      const idx = prev.findIndex((r) => r.id === receiptId);
      const copy = [...prev];
      copy.splice(idx, 1, ...newEntries);
      return copy;
    });

    setActiveEditReceipt(null);
  };

  // Submit all staged receipts to demo ledger / approvals queue
  const handleSubmitAll = () => {
    if (stagedReceipts.length === 0) return;

    const receiptsToAdd: ReceiptData[] = stagedReceipts.map((staged, idx) => {
      const totalNum = parseFloat(String(staged.total)) || 0;
      const vatNum = parseFloat(String(staged.vat)) || 0;
      const qtyNum = staged.qty ? (parseFloat(String(staged.qty)) || 1) : 1;
      return {
        id: `demo-receipt-${Date.now()}-${idx}`,
        date: toIsoDate(staged.date) || staged.date || new Date().toISOString().split('T')[0],
        receiptNo: staged.receiptNo,
        payee: staged.payee,
        vendorTin: staged.vendorTin || null,
        description: staged.description || 'Scanned receipt entry',
        department: staged.department || 'Administration',
        project: 'Demo Operations',
        expenseCode: staged.category || 'General',
        paymentMethod: staged.currency === 'KHR' ? 'KHQR' : 'Card',
        currency: staged.currency,
        rate: exchangeRate,
        amountExclVat: totalNum - vatNum,
        vat: vatNum,
        total: totalNum,
        totalBaseEquiv: staged.currency === 'KHR' ? totalNum : totalNum * exchangeRate,
        status: 'PENDING',
        claimant: { name: 'Demo Visitor', email: 'guest@komnottra.org' },
        imageUrl: staged.imageUrl,
        type: staged.type,
        qty: qtyNum,
        items: staged.items || [],
      };
    });

    addReceipts(receiptsToAdd);
    setStagedReceipts([]);
    router.push('/demo/approvals');
  };

  // Batch summary calculations (separated by Expense vs Income)
  const expenseItems = stagedReceipts.filter((r) => r.type !== 'INCOME');
  const incomeItems = stagedReceipts.filter((r) => r.type === 'INCOME');

  const expenseUsd = expenseItems.reduce(
    (acc, r) => acc + (r.currency === 'USD' ? r.total : r.total / exchangeRate),
    0
  );
  const expenseKhr = expenseItems.reduce(
    (acc, r) => acc + (r.currency === 'KHR' ? r.total : r.total * exchangeRate),
    0
  );

  const incomeUsd = incomeItems.reduce(
    (acc, r) => acc + (r.currency === 'USD' ? r.total : r.total / exchangeRate),
    0
  );
  const incomeKhr = incomeItems.reduce(
    (acc, r) => acc + (r.currency === 'KHR' ? r.total : r.total * exchangeRate),
    0
  );

  return (
    <div style={{ maxWidth: '1060px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header */}
      <div style={{ textAlign: stagedReceipts.length > 0 ? 'center' : 'left' }}>
        <h1 style={{ fontSize: '24px', fontWeight: 800, margin: '0 0 6px 0', color: '#1F1916' }}>
          {stagedReceipts.length > 0 ? `Review Staged Receipts (${stagedReceipts.length})` : 'Scan Receipts'}
        </h1>
        <p
          style={{
            margin: 0,
            color: '#6B5E55',
            fontSize: '14px',
            maxWidth: '600px',
            marginInline: stagedReceipts.length > 0 ? 'auto' : '0',
          }}
        >
          {stagedReceipts.length > 0
            ? 'Click any receipt card to inspect the image and edit details before submitting all for approval.'
            : 'Upload receipt images in batch or capture photos with your device camera.'}
        </p>

        {/* Centered Upload More and Capture Photo Buttons */}
        {stagedReceipts.length > 0 && !isScanning && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              gap: '12px',
              marginTop: '16px',
              flexWrap: 'wrap',
            }}
          >
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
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
                boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                transition: 'all 0.15s ease',
              }}
            >
              <Upload size={15} /> Upload More
            </button>
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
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
                boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                transition: 'all 0.15s ease',
              }}
            >
              <Camera size={15} /> Capture Photo
            </button>
          </div>
        )}
      </div>

      {errorMessage && (
        <div
          style={{
            background: '#FCE8E6',
            border: '1px solid #F7A8A3',
            color: '#C5221F',
            padding: '12px 16px',
            borderRadius: '10px',
            fontSize: '13px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <AlertTriangle size={16} /> {errorMessage}
        </div>
      )}

      {/* Hidden File / Camera Inputs (multiple enabled) */}
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/*"
        multiple
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      {/* Upload and Capture Actions (Initial Screen when 0 staged receipts) */}
      {stagedReceipts.length === 0 && !isScanning && (
        <div className={styles.scanActionsGrid}>
          {/* Upload */}
          <div
            onClick={() => uploadInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDrop}
            className={`${styles.scanOptionCard} ${styles.scanOptionCardUpload} ${isDragOver ? styles.scanOptionCardDragOver : ''}`}
          >
            <div className={`${styles.scanOptionIconWrapper} ${styles.scanOptionIconUpload}`}>
              <Upload size={26} />
            </div>
            <div>
              <h2 className={styles.scanOptionTitle}>Upload in Batches</h2>
              <p className={styles.scanOptionDesc}>Select single or multiple receipt photos</p>
            </div>
          </div>

          {/* Capture */}
          <div
            onClick={() => cameraInputRef.current?.click()}
            className={styles.scanOptionCard}
          >
            <div className={`${styles.scanOptionIconWrapper} ${styles.scanOptionIconCapture}`}>
              <Camera size={26} />
            </div>
            <div>
              <h2 className={styles.scanOptionTitle}>Capture Photo</h2>
              <p className={styles.scanOptionDesc}>Snap receipt photos with device camera</p>
            </div>
          </div>
        </div>
      )}

      {/* Loading Scanning State */}
      {isScanning && (
        <div
          style={{
            background: '#FFFFFF',
            borderRadius: '16px',
            border: '1px solid #EFE8DE',
            padding: '48px 24px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '16px',
          }}
        >
          <div
            style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              background: 'rgba(122, 34, 43, 0.1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#7A222B',
              animation: 'spin 1.5s linear infinite',
            }}
          >
            <RefreshCw size={28} />
          </div>
          <div>
            <div style={{ fontSize: '16px', fontWeight: 700, color: '#1F1916' }}>
              {scanStepText || 'Processing receipt...'}
            </div>
          </div>
        </div>
      )}

      {/* Grid of Staged Receipt Cards */}
      {stagedReceipts.length > 0 && !isScanning && (
        <>
          <div className={styles.batchGrid}>
            {stagedReceipts.map((item) => {
              const isIncome = item.type === 'INCOME';
              return (
                <div
                  key={item.id}
                  className={styles.batchCard}
                  onClick={() => setActiveEditReceipt({ ...item })}
                  title="Click to inspect large photo & edit fields"
                >
                  {/* Top Bar inside Card */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: 800,
                        textTransform: 'uppercase',
                        padding: '2px 8px',
                        borderRadius: '4px',
                        background: isIncome ? '#E6F4EA' : '#FCE8E6',
                        color: isIncome ? '#0F766E' : '#7A222B',
                      }}
                    >
                      {isIncome ? 'Income' : 'Expense'}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {item.isReviewed ? (
                        <span
                          style={{
                            fontSize: '10px',
                            fontWeight: 800,
                            background: '#E6F4EA',
                            color: '#137333',
                            padding: '2px 6px',
                            borderRadius: '4px',
                          }}
                        >
                          Reviewed ✓
                        </span>
                      ) : (
                        <span
                          style={{
                            fontSize: '10px',
                            fontWeight: 700,
                            background: '#FEF3C7',
                            color: '#B45309',
                            padding: '2px 6px',
                            borderRadius: '4px',
                          }}
                        >
                          Click to review
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteStagedReceipt(item.id);
                        }}
                        style={{
                          background: '#FCE8E6',
                          border: 'none',
                          borderRadius: '6px',
                          padding: '4px',
                          cursor: 'pointer',
                          color: '#C5221F',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                        title="Remove receipt from batch"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  {/* Thumbnail Image */}
                  <div className={styles.batchCardImgWrapper}>
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.payee}
                        className={styles.batchCardImg}
                        style={item.rotation ? { transform: `rotate(${item.rotation}deg)` } : undefined}
                      />
                    ) : (
                      <Camera size={32} color="#8C8075" />
                    )}
                  </div>

                  {/* Receipt Meta */}
                  <div>
                    <div
                      style={{
                        fontWeight: 800,
                        fontSize: '15px',
                        color: '#1F1916',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.payee}
                    </div>
                    <div style={{ fontSize: '11px', color: '#8C8075', marginTop: '2px' }}>
                      {item.date} · {item.category || 'General'}
                    </div>
                    {item.items && item.items.length > 0 && (
                      <div style={{ marginTop: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span
                          style={{
                            fontSize: '10px',
                            fontWeight: 700,
                            background: '#F8F5EE',
                            border: '1px solid #EFE8DE',
                            color: '#7A222B',
                            padding: '2px 6px',
                            borderRadius: '4px',
                          }}
                        >
                          {item.items.length} items (qty: {item.qty || item.items.reduce((acc, it) => acc + (Number(it.qty) || 1), 0)})
                        </span>
                      </div>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: '8px' }}>
                      <div
                        style={{
                          fontSize: '16px',
                          fontWeight: 800,
                          color: isIncome ? '#0D9488' : '#7A222B',
                        }}
                      >
                        {isIncome ? '+' : '-'}{item.currency === 'USD' ? `$${Number(item.total).toFixed(2)}` : `${Number(item.total).toLocaleString()} ៛`}
                      </div>
                      <div style={{ fontSize: '11px', color: '#8C8075' }}>
                        {item.currency === 'USD'
                          ? `≈ ${(item.total * exchangeRate).toLocaleString()} ៛`
                          : `≈ $${(item.total / exchangeRate).toFixed(2)}`}
                      </div>
                    </div>
                  </div>

                  {/* Bottom Action Prompt */}
                  <div
                    style={{
                      borderTop: '1px solid #EFE8DE',
                      paddingTop: '8px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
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

          {/* Bottom Total & Submit Bar */}
          <div
            style={{
              background: '#FFFFFF',
              borderRadius: '14px',
              border: '1px solid #EFE8DE',
              padding: '18px 20px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '16px',
              boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '28px', flexWrap: 'wrap' }}>
              {/* Total Expenses */}
              <div>
                <div
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    color: '#8C8075',
                    textTransform: 'uppercase',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <ArrowUpRight size={13} color="#7A222B" /> Total Expenses
                </div>
                <div style={{ fontSize: '18px', fontWeight: 800, color: '#7A222B', marginTop: '2px' }}>
                  {isUsd ? `-$${expenseUsd.toFixed(2)}` : `-${Math.round(expenseKhr).toLocaleString()} ៛`}
                  <span style={{ fontSize: '12px', fontWeight: 600, color: '#8C8075', marginLeft: '6px' }}>
                    ({isUsd ? `≈ ${Math.round(expenseKhr).toLocaleString()} ៛` : `≈ $${expenseUsd.toFixed(2)}`})
                  </span>
                </div>
              </div>

              {/* Total Income */}
              <div>
                <div
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    color: '#8C8075',
                    textTransform: 'uppercase',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <ArrowDownLeft size={13} color="#0D9488" /> Total Income
                </div>
                <div style={{ fontSize: '18px', fontWeight: 800, color: '#0D9488', marginTop: '2px' }}>
                  {isUsd ? `+$${incomeUsd.toFixed(2)}` : `+${Math.round(incomeKhr).toLocaleString()} ៛`}
                  <span style={{ fontSize: '12px', fontWeight: 600, color: '#8C8075', marginLeft: '6px' }}>
                    ({isUsd ? `≈ ${Math.round(incomeKhr).toLocaleString()} ៛` : `≈ $${incomeUsd.toFixed(2)}`})
                  </span>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setStagedReceipts([])}
                style={{
                  background: '#F4EFE6',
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
                style={{
                  background: '#137333',
                  color: '#FFFFFF',
                  border: 'none',
                  padding: '10px 22px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: '0 2px 8px rgba(19, 115, 51, 0.25)',
                }}
              >
                <CheckCircle2 size={16} /> Submit All for Approval →
              </button>
            </div>
          </div>
        </>
      )}

      {/* 2-Block Inspection & Edit Modal for Staged Item */}
      {activeEditReceipt && (
        <StagedReceiptEditModal
          key={activeEditReceipt.id}
          item={activeEditReceipt}
          categories={categories}
          departments={departments}
          exchangeRate={exchangeRate}
          onSave={handleUpdateStagedReceipt}
          onDelete={handleDeleteStagedReceipt}
          onSplit={handleSplitReceipt}
          onClose={() => setActiveEditReceipt(null)}
        />
      )}
    </div>
  );
}
