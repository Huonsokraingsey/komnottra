'use client';

import React, { useState } from 'react';
import {
  Receipt,
  X,
  Camera,
  Trash2,
  Check,
  XCircle,
  ExternalLink,
  ShieldCheck,
  TrendingUp,
  Loader2,
  Maximize2,
  Plus,
} from 'lucide-react';
import { useUI } from '@/context/UIContext';
import { useCurrentUser } from '@/hooks/useSession';
import { useWorkspaceInfo } from '@/hooks/useWorkspaceSettings';
import { useDeleteReceipt, useReceiptDecision, useUpdateReceipt } from '@/hooks/useReceiptActions';
import { toIsoDate } from '@/lib/dateUtils';
import { ReceiptLineItem } from '@/types';
import styles from '@/styles/dashboard.module.css';

export function EditReceiptModal() {
  const { currentUser } = useCurrentUser();
  const { workspaceSettings } = useWorkspaceInfo();
  const { editingReceipt, handleCloseEditModal, editFormData, setEditFormData, setFullscreenPhotoUrl, setIsLightboxZoomed, setSettingsNotice } = useUI();

  const updateReceipt = useUpdateReceipt();
  const decision = useReceiptDecision();
  const deleteReceipt = useDeleteReceipt();
  const [actionError, setActionError] = useState<string>('');
  const isSavingEdit = updateReceipt.isPending || decision.isPending;
  const isDeletingReceipt = deleteReceipt.isPending;

  if (!editingReceipt) return null;

  // The form's values, in the shape the backend expects.
  const formChanges = () => ({
    payee: editFormData.payee.trim() || 'Unknown Vendor',
    receiptNo: editFormData.receiptNo.trim() || '—',
    date: toIsoDate(editFormData.date) || editFormData.date || new Date().toISOString().split('T')[0],
    total: parseFloat(String(editFormData.total)) || 0,
    currency: editFormData.currency,
    vat: parseFloat(String(editFormData.vat)) || 0,
    vendorTin: editFormData.vendorTin.trim() || '—',
    expenseCode: editFormData.expenseCode,
    department: editFormData.department,
    description: editFormData.description,
    items: editFormData.items,
    qty: editFormData.qty,
    type: (editFormData.type === 'INCOME' ? 'INCOME' : 'EXPENSE') as 'INCOME' | 'EXPENSE',
  });

  // Errors (e.g. "You can only edit your own receipts.") show inside the pop-up.
  const done = (notice: string) => {
    setActionError('');
    handleCloseEditModal();
    setSettingsNotice(notice);
  };
  const failed = (err: Error) => setActionError(err.message);

  const handleSaveEditReceipt = () => {
    updateReceipt.mutate(
      { id: editingReceipt.id, changes: formChanges() },
      { onSuccess: () => done('Receipt details successfully updated!'), onError: failed }
    );
  };

  const handleSaveAndApproveReceipt = () => {
    updateReceipt.mutate(
      { id: editingReceipt.id, changes: { ...formChanges(), status: 'APPROVED' } },
      { onSuccess: () => done('Receipt approved and added to reports!'), onError: failed }
    );
  };

  const handleReject = () => {
    decision.mutate(
      { id: editingReceipt.id, action: 'reject' },
      { onSuccess: () => done('Receipt claim rejected.'), onError: failed }
    );
  };

  const handleDeleteReceipt = () => {
    if (!window.confirm('Are you sure you want to delete this receipt? This action cannot be undone.')) return;
    deleteReceipt.mutate(editingReceipt.id, {
      onSuccess: () => done('Receipt deleted successfully.'),
      onError: failed,
    });
  };

  const isOwner = currentUser?.role === 'OWNER';
  const isPending = editingReceipt.status === 'PENDING';
  const isIncome = editFormData.type === 'INCOME';

  const exchangeRate = workspaceSettings.exchangeRate || 4100;
  const numTotal = parseFloat(editFormData.total) || 0;
  const isUsd = editFormData.currency === 'USD';
  const convertedAmount = isUsd ? Math.round(numTotal * exchangeRate) : numTotal / exchangeRate;
  const formattedConverted = isUsd
    ? `≈ ${convertedAmount.toLocaleString()} ៛ (at rate 1 USD = ${exchangeRate.toLocaleString()} KHR)`
    : `≈ $${convertedAmount.toFixed(2)} USD (at rate 1 USD = ${exchangeRate.toLocaleString()} KHR)`;

  const allCategories = Array.from(
    new Set(
      [
        ...(workspaceSettings.expenseCodes || []),
        editFormData.expenseCode,
        'Meals',
        'Transport',
        'Office supplies',
        'Utilities',
        'Accommodation',
        'Other',
      ].filter(Boolean)
    )
  ) as string[];

  const allDepartments = Array.from(
    new Set(
      [
        ...(workspaceSettings.departments || []),
        editFormData.department,
        'Administration',
        'Sales',
        'Engineering',
        'Operations',
        'Finance',
        'General',
      ].filter(Boolean)
    )
  ) as string[];

  const items = editFormData.items && editFormData.items.length > 0
    ? editFormData.items
    : [{ name: '', qty: 1, unitPrice: null, total: null }];

  const handleItemChange = (index: number, field: keyof ReceiptLineItem, value: any) => {
    const updated = [...items];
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

    setEditFormData((prev) => ({
      ...prev,
      items: updated,
    }));
  };

  const handleAddItem = () => {
    setEditFormData((prev) => ({
      ...prev,
      items: [...items, { name: '', qty: 1, unitPrice: null, total: null }],
    }));
  };

  const handleRemoveItem = (index: number) => {
    const updated = items.filter((_, idx) => idx !== index);
    const safeItems = updated.length > 0 ? updated : [{ name: '', qty: 1, unitPrice: null, total: null }];
    setEditFormData((prev) => ({
      ...prev,
      items: safeItems,
    }));
  };

  const itemsSum = items.reduce((acc, it) => acc + (parseFloat(String(it.total || 0)) || 0), 0);

  return (
    <div className={styles.modalOverlay} onClick={handleCloseEditModal}>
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
                background: isPending ? '#FEF3C7' : editingReceipt.status === 'APPROVED' ? '#DCFCE7' : '#F3F4F6',
                color: isPending ? '#92400E' : editingReceipt.status === 'APPROVED' ? '#166534' : '#475569',
              }}
            >
              {editingReceipt.status || 'PENDING'}
            </span>
            <span style={{ fontSize: '13px', fontWeight: 700, color: '#6B5E55' }}>
              Receipt #{editFormData.receiptNo || '—'} · {toIsoDate(editFormData.date) || editFormData.date}
            </span>
          </div>

          <button
            type="button"
            onClick={handleCloseEditModal}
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
          {/* Block 1: Left Big Image */}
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
              {editingReceipt.imageUrl && (
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setFullscreenPhotoUrl(editingReceipt.imageUrl);
                      setIsLightboxZoomed(false);
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '11px',
                      fontWeight: 700,
                      color: '#7A222B',
                      background: '#FFF',
                      border: '1px solid #EFE8DE',
                      padding: '4px 8px',
                      borderRadius: '6px',
                      cursor: 'pointer',
                    }}
                  >
                    <Maximize2 size={12} /> Zoom
                  </button>
                  <a
                    href={editingReceipt.imageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '11px',
                      fontWeight: 700,
                      color: '#7A222B',
                      background: '#FFF',
                      border: '1px solid #EFE8DE',
                      padding: '4px 8px',
                      borderRadius: '6px',
                      textDecoration: 'none',
                    }}
                  >
                    <ExternalLink size={12} /> Open Full Size
                  </a>
                </div>
              )}
            </div>

            {editingReceipt.imageUrl ? (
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
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={editingReceipt.imageUrl}
                  alt={editFormData.payee || 'Receipt Image'}
                  className={styles.modalImage}
                  onClick={() => {
                    setFullscreenPhotoUrl(editingReceipt.imageUrl);
                    setIsLightboxZoomed(false);
                  }}
                  style={{ cursor: 'zoom-in' }}
                  title="Click to zoom in"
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

          {/* Block 2: Editable Form Fields */}
          <div className={styles.modalFormBlock}>
            {/* Transaction Type Toggle */}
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
                  onClick={() => setEditFormData((prev) => ({ ...prev, type: 'EXPENSE' }))}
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
                  onClick={() => setEditFormData((prev) => ({ ...prev, type: 'INCOME' }))}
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
                value={editFormData.payee}
                onChange={(e) => setEditFormData((prev) => ({ ...prev, payee: e.target.value }))}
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
                  value={toIsoDate(editFormData.date)}
                  onChange={(e) => setEditFormData((prev) => ({ ...prev, date: e.target.value }))}
                />
              </div>
              <div>
                <label className={styles.formLabel}>Receipt / Invoice #</label>
                <input
                  type="text"
                  className={styles.formInput}
                  value={editFormData.receiptNo}
                  onChange={(e) => setEditFormData((prev) => ({ ...prev, receiptNo: e.target.value }))}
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
                  value={editFormData.total}
                  onChange={(e) => setEditFormData((prev) => ({ ...prev, total: e.target.value }))}
                />
              </div>
              <div>
                <label className={styles.formLabel}>Currency</label>
                <select
                  className={styles.formInput}
                  value={editFormData.currency}
                  onChange={(e) => setEditFormData((prev) => ({ ...prev, currency: e.target.value as 'KHR' | 'USD' }))}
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
                  value={editFormData.vat}
                  onChange={(e) => setEditFormData((prev) => ({ ...prev, vat: e.target.value }))}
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
                  value={editFormData.vendorTin}
                  onChange={(e) => setEditFormData((prev) => ({ ...prev, vendorTin: e.target.value }))}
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
                  value={editFormData.expenseCode}
                  onChange={(e) => setEditFormData((prev) => ({ ...prev, expenseCode: e.target.value }))}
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
                  value={editFormData.department}
                  onChange={(e) => setEditFormData((prev) => ({ ...prev, department: e.target.value }))}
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
                      {items.map((it, idx) => (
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
                        {editFormData.currency === 'USD' ? `$${itemsSum.toFixed(2)}` : `${Math.round(itemsSum).toLocaleString()} ៛`}
                      </strong>
                    </span>
                    {itemsSum > 0 && Math.abs(itemsSum - Number(editFormData.total)) > 0.01 && (
                      <button
                        type="button"
                        onClick={() => setEditFormData((prev) => ({ ...prev, total: String(itemsSum.toFixed(2)) }))}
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
                value={editFormData.description}
                onChange={(e) => setEditFormData((prev) => ({ ...prev, description: e.target.value }))}
                placeholder="What was this for? e.g. Office electricity, October"
                maxLength={300}
              />
            </div>
          </div>
        </div>

        {actionError && (
          <div
            role="alert"
            style={{ margin: '0 20px 12px', padding: '10px 12px', borderRadius: '10px', background: '#FFF1F2', border: '1px solid #F7C5C0', color: '#9F1D2A', fontSize: '13px' }}
          >
            {actionError}
          </div>
        )}

        {/* Modal Footer */}
        <div className={styles.modalFooter} style={{ justifyContent: 'space-between' }}>
          <button
            type="button"
            onClick={handleDeleteReceipt}
            disabled={isDeletingReceipt || isSavingEdit}
            style={{
              background: '#FCE8E6',
              border: '1px solid #F7C5C0',
              color: '#C5221F',
              padding: '9px 14px',
              borderRadius: '8px',
              fontSize: '12px',
              fontWeight: 700,
              cursor: isDeletingReceipt ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <Trash2 size={14} /> {isDeletingReceipt ? 'Deleting...' : 'Delete Receipt'}
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={handleCloseEditModal}
              disabled={isSavingEdit}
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

            {/* If pending and user is Owner: Show 1-click Approve and Reject */}
            {isPending && isOwner ? (
              <>
                <button
                  type="button"
                  onClick={handleReject}
                  disabled={isSavingEdit}
                  style={{
                    background: '#FEE2E2',
                    border: '1px solid #FECACA',
                    color: '#B91C1C',
                    padding: '9px 16px',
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
                  onClick={handleSaveAndApproveReceipt}
                  disabled={isSavingEdit}
                  style={{
                    background: '#137333',
                    border: 'none',
                    color: '#FFFFFF',
                    padding: '9px 20px',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: isSavingEdit ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    boxShadow: '0 2px 6px rgba(19, 115, 51, 0.25)',
                  }}
                >
                  {isSavingEdit ? (
                    <>
                      <Loader2 size={14} className={styles.spinning} /> Approving...
                    </>
                  ) : (
                    <>
                      <Check size={14} /> Approve
                    </>
                  )}
                </button>
              </>
            ) : isOwner ? (
              <button
                type="button"
                onClick={() => handleSaveEditReceipt()}
                disabled={isSavingEdit}
                style={{
                  background: '#7A222B',
                  border: 'none',
                  color: '#FFFFFF',
                  padding: '9px 18px',
                  borderRadius: '8px',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: isSavingEdit ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                {isSavingEdit ? (
                  <>
                    <Loader2 size={14} className={styles.spinning} /> Saving...
                  </>
                ) : (
                  <>
                    <Check size={14} /> Save Corrections
                  </>
                )}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

export default EditReceiptModal;
