'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  Camera,
  CheckSquare,
  FileSpreadsheet,
  Settings,
  RotateCcw,
  LogIn,
  X,
  ExternalLink,
  ShieldCheck,
  CheckCircle,
  XCircle,
  Save,
  Check,
  Plus,
  Trash2,
} from 'lucide-react';
import { ReceiptData, ReceiptLineItem } from '@/types';
import { ReceiptIcon } from '@/components/ReceiptIcon';
import { DemoProvider, useDemo } from '@/context/DemoContext';
import { toIsoDate } from '@/lib/dateUtils';
import { parseItemsFromDescription } from './scan/page';
import styles from './demo.module.css';

function ReceiptEditModalInner({
  receipt,
  onClose,
}: {
  receipt: ReceiptData;
  onClose: () => void;
}) {
  const {
    updateReceipt,
    approveReceipt,
    rejectReceipt,
    categories,
    departments,
    exchangeRate,
    baseCurrency,
  } = useDemo();

  const [form, setForm] = useState<ReceiptData>(() => {
    let initialItems = receipt.items && receipt.items.length > 0 ? [...receipt.items] : [];
    if (initialItems.length === 0 && receipt.description) {
      initialItems = parseItemsFromDescription(receipt.description);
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
      ...receipt,
      date: toIsoDate(receipt.date) || receipt.date || new Date().toISOString().split('T')[0],
      items: initialItems,
    };
  });
  const [savedFeedback, setSavedFeedback] = useState(false);

  const handleFieldChange = (field: keyof ReceiptData, value: any) => {
    setForm((prev) => ({
      ...prev,
      [field]: value,
    }));
    setSavedFeedback(false);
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
        : (prev.description || '');
      const newTotalQty = updated.reduce((sum, it) => sum + (parseFloat(String(it.qty)) || 1), 0);

      return {
        ...prev,
        items: updated,
        description: newDesc,
        qty: newTotalQty > 0 ? newTotalQty : prev.qty,
      };
    });
    setSavedFeedback(false);
  };

  const handleAddItem = () => {
    setForm((prev) => ({
      ...prev,
      items: [
        ...(prev.items || []),
        { name: '', qty: 1, unitPrice: null, total: null },
      ],
    }));
    setSavedFeedback(false);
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
    setSavedFeedback(false);
  };

  const itemsSum = (form.items || []).reduce((acc, it) => acc + (parseFloat(String(it.total || 0)) || 0), 0);

  const computeNormalized = (data: ReceiptData): ReceiptData => {
    const totalNum = parseFloat(String(data.total)) || 0;
    const vatNum = parseFloat(String(data.vat)) || 0;
    const cleanItems = (data.items || []).filter((it) => it.name && it.name.trim());
    const qtyVal = cleanItems.reduce((acc, it) => acc + (parseFloat(String(it.qty)) || 1), 0) || (parseFloat(String(data.qty)) || 1);
    const newDesc = cleanItems.length > 0
      ? cleanItems
          .map(
            (it) =>
              `${it.name.trim()} (x${it.qty || 1}${it.total != null ? ` - $${Number(it.total).toFixed(2)}` : ''})`
          )
          .join(', ')
      : (data.description || '');

    return {
      ...data,
      date: toIsoDate(data.date) || data.date || new Date().toISOString().split('T')[0],
      total: totalNum,
      vat: vatNum,
      qty: qtyVal,
      description: newDesc,
      items: cleanItems.length > 0 ? cleanItems : (data.items || []),
      amountExclVat: totalNum - vatNum,
      totalBaseEquiv:
        data.currency === baseCurrency
          ? totalNum
          : data.currency === 'USD'
          ? totalNum * exchangeRate
          : totalNum / exchangeRate,
    };
  };

  const handleSave = () => {
    const updated = computeNormalized(form);
    updateReceipt(updated);
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 2200);
  };

  const handleApprove = () => {
    const updated = computeNormalized({
      ...form,
      status: 'APPROVED',
      approvedBy: { name: 'Demo Executive', email: 'demo@komnottra.org' },
    });
    updateReceipt(updated);
    approveReceipt(updated.id);
    onClose();
  };

  const handleReject = () => {
    rejectReceipt(form.id);
    onClose();
  };

  const isIncome = form.type === 'INCOME';
  const isPending = form.status === 'PENDING';
  const isApproved = form.status === 'APPROVED';

  // Available categories list ensuring current category is included
  const allCategories = Array.from(
    new Set(
      [...(categories || []), form.expenseCode, 'Meals', 'Transport', 'Office supplies', 'Utilities', 'Other'].filter(
        Boolean
      )
    )
  ) as string[];

  // Available departments list ensuring current department is included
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
                textTransform: 'uppercase',
                padding: '3px 10px',
                borderRadius: '6px',
                background: isApproved ? '#E6F4EA' : isPending ? '#FEF3C7' : '#FCE8E6',
                color: isApproved ? '#137333' : isPending ? '#B45309' : '#C5221F',
              }}
            >
              {form.status}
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
              transition: 'background 0.15s ease',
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
                }}
              >
                <img
                  src={form.imageUrl}
                  alt={form.payee || 'Receipt Image'}
                  className={styles.modalImage}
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
                <div
                  style={{
                    width: '48px',
                    height: '48px',
                    borderRadius: '50%',
                    background: '#F8F5EE',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#7A222B',
                    marginBottom: '12px',
                  }}
                >
                  <Camera size={24} />
                </div>
                <div style={{ fontSize: '14px', fontWeight: 700, color: '#1F1916' }}>
                  No Image Preview
                </div>
                <div style={{ fontSize: '12px', color: '#8C8075', marginTop: '4px' }}>
                  This entry was created manually or without photo upload.
                </div>
              </div>
            )}
          </div>

          {/* Block 2: Editable Fields Form */}
          <div className={styles.modalFormBlock}>
            {/* Classification Toggle: Expense vs Income */}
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

            {/* Currency conversion preview */}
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
                  value={form.expenseCode || ''}
                  onChange={(e) => handleFieldChange('expenseCode', e.target.value)}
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

              <div
                style={{
                  border: '1.5px solid #EFE8DE',
                  borderRadius: '8px',
                  overflow: 'hidden',
                  background: '#FFFFFF',
                }}
              >
                <div style={{ overflowX: 'auto', maxHeight: '180px' }}>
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
                value={form.description || ''}
                onChange={(e) => handleFieldChange('description', e.target.value)}
                placeholder="Optional memo or description for internal audit..."
              />
            </div>
          </div>
        </div>

        {/* Modal Footer with Actions */}
        <div className={styles.modalFooter} style={{ justifyContent: 'flex-end' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {isPending ? (
              <>
                <button
                  type="button"
                  onClick={handleReject}
                  style={{
                    background: '#FCE8E6',
                    border: '1px solid #F7C5C0',
                    color: '#C5221F',
                    padding: '9px 16px',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <XCircle size={14} /> Reject
                </button>
                <button
                  type="button"
                  onClick={handleApprove}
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
                  <CheckCircle size={14} /> Approve
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleSave}
                style={{
                  background: savedFeedback ? '#137333' : '#7A222B',
                  color: '#FFFFFF',
                  border: 'none',
                  padding: '9px 16px',
                  borderRadius: '8px',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  transition: 'background 0.2s ease',
                }}
              >
                {savedFeedback ? (
                  <>
                    <Check size={14} /> Saved ✓
                  </>
                ) : (
                  <>
                    <Save size={14} /> Save
                  </>
                )}
              </button>
            )}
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
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function DemoModal() {
  const { selectedReceiptForModal, setSelectedReceiptForModal } = useDemo();

  if (!selectedReceiptForModal) return null;

  return (
    <ReceiptEditModalInner
      key={selectedReceiptForModal.id}
      receipt={selectedReceiptForModal}
      onClose={() => setSelectedReceiptForModal(null)}
    />
  );
}

function DemoShellContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { pendingCount, resetDemoData } = useDemo();

  return (
    <div className={styles.demoShell}>
      {/* Top Demo Banner */}
      <div className={styles.topBanner}>
        <div className={styles.bannerLeft}>
          <span className={styles.bannerPill}>LIVE DEMO SANDBOX</span>
        </div>
        <div className={styles.bannerActions}>
          <button
            type="button"
            className={styles.bannerResetBtn}
            onClick={() => {
              if (confirm('Clear all demo receipts and reset the ledger?')) {
                resetDemoData();
              }
            }}
          >
            <RotateCcw size={13} />
            <span className={styles.bannerBtnTextFull}>Clear Demo Data</span>
            <span className={styles.bannerBtnTextShort}>Clear</span>
          </button>
          <Link href="/login" className={styles.bannerLoginBtn}>
            <LogIn size={13} />
            <span className={styles.bannerBtnTextFull}>Sign In to Real App</span>
            <span className={styles.bannerBtnTextShort}>Sign In</span>
          </Link>
        </div>
      </div>

      {/* Main Navbar */}
      <header className={styles.navbar}>
        <div className={styles.navContainer}>
          <Link href="/demo/home" className={styles.brandLink}>
            <div className={styles.logoIcon}>
              <ReceiptIcon size={26} />
            </div>
            <div className={styles.brandText}>
              <span className={styles.brandName}>Komnottra</span>
              <span className={styles.brandSub}>កំណត់ត្រា · Demo Sandbox</span>
            </div>
          </Link>

          <nav className={styles.navMenu}>
            <Link
              href="/demo/home"
              className={`${styles.navItem} ${pathname === '/demo/home' || pathname === '/demo' ? styles.navItemActive : ''}`}
            >
              <Home size={16} /> Dashboard
            </Link>

            <Link
              href="/demo/scan"
              className={`${styles.navItem} ${pathname === '/demo/scan' ? styles.navItemActive : ''}`}
            >
              <Camera size={16} /> Scan Receipt
            </Link>

            <Link
              href="/demo/approvals"
              className={`${styles.navItem} ${pathname === '/demo/approvals' ? styles.navItemActive : ''}`}
            >
              <CheckSquare size={16} /> Approvals
              {pendingCount > 0 && <span className={styles.badgePill}>{pendingCount}</span>}
            </Link>

            <Link
              href="/demo/reports"
              className={`${styles.navItem} ${pathname === '/demo/reports' ? styles.navItemActive : ''}`}
            >
              <FileSpreadsheet size={16} /> Export
            </Link>

            <Link
              href="/demo/settings"
              className={`${styles.navItem} ${pathname === '/demo/settings' ? styles.navItemActive : ''}`}
            >
              <Settings size={16} /> Settings
            </Link>
          </nav>
        </div>
      </header>

      {/* Main Page Area */}
      <main className={styles.mainContent}>{children}</main>

      {/* Mobile Bottom Tabs */}
      <nav className={styles.mobileTabs}>
        <Link
          href="/demo/home"
          className={`${styles.mobileTabItem} ${pathname === '/demo/home' || pathname === '/demo' ? styles.mobileTabItemActive : ''}`}
        >
          <Home size={19} />
          <span>Home</span>
        </Link>

        <Link
          href="/demo/approvals"
          className={`${styles.mobileTabItem} ${pathname === '/demo/approvals' ? styles.mobileTabItemActive : ''}`}
        >
          <div className={styles.tabIconWrapper}>
            <CheckSquare size={19} />
            {pendingCount > 0 && <span className={styles.mobileBadge}>{pendingCount}</span>}
          </div>
          <span>Approvals</span>
        </Link>

        <Link
          href="/demo/scan"
          className={`${styles.mobileTabCenter} ${pathname === '/demo/scan' ? styles.mobileTabCenterActive : ''}`}
        >
          <div className={styles.mobileTabCenterIcon}>
            <Camera size={22} />
          </div>
          <span>Scan</span>
        </Link>

        <Link
          href="/demo/reports"
          className={`${styles.mobileTabItem} ${pathname === '/demo/reports' ? styles.mobileTabItemActive : ''}`}
        >
          <FileSpreadsheet size={19} />
          <span>Export</span>
        </Link>

        <Link
          href="/demo/settings"
          className={`${styles.mobileTabItem} ${pathname === '/demo/settings' ? styles.mobileTabItemActive : ''}`}
        >
          <Settings size={19} />
          <span>Settings</span>
        </Link>
      </nav>

      {/* Global Demo Modals */}
      <DemoModal />
    </div>
  );
}

export default function DemoLayout({ children }: { children: React.ReactNode }) {
  return (
    <DemoProvider>
      <DemoShellContent>{children}</DemoShellContent>
    </DemoProvider>
  );
}

