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
import { toIsoDate, formatDisplayDate } from '@/lib/dateUtils';
import { ReceiptLineItem } from '@/types';
import styles from '@/styles/dashboard.module.css';
import { ItemsTotalCheck } from '@/components/ItemsTotalCheck';
import { ReceiptPhotoViewer } from '@/components/ReceiptPhotoViewer';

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
          <div className={styles.modalTitleBlock}>
            <div className={styles.modalTitle}>{editFormData.payee || editingReceipt.payee || 'Receipt'}</div>
            <div className={styles.modalMeta}>
              <span className={isIncome ? styles.metaIncome : styles.metaExpense}>{isIncome ? 'Income' : 'Expense'}</span>
              <span>·</span>
              <span>Receipt #{editFormData.receiptNo || '—'}</span>
              <span>·</span>
              <span>{formatDisplayDate(editFormData.date)}</span>
              <span>·</span>
              <span
                className={
                  isPending
                    ? styles.metaPending
                    : editingReceipt.status === 'APPROVED'
                      ? styles.metaApproved
                      : styles.metaRejected
                }
              >
                {(editingReceipt.status || 'PENDING').charAt(0) + (editingReceipt.status || 'PENDING').slice(1).toLowerCase()}
              </span>
            </div>
          </div>

          <button
            className={`${styles.btnGhost} ${styles.btnIcon}`}
            type="button"
            onClick={handleCloseEditModal}
          >
            <X size={16} />
          </button>
        </div>

        {/* 2-Block Body */}
        <div className={styles.modalBody}>
          {/* Block 1: Left Big Image */}
          <div className={styles.modalImageBlock}>
            {editingReceipt.imageUrl ? (
              <ReceiptPhotoViewer
                src={editingReceipt.imageUrl}
                alt={editFormData.payee || 'Receipt Image'}
                actions={
                  <>
                    <button
                      type="button"
                      className={styles.photoAction}
                      onClick={() => {
                        setFullscreenPhotoUrl(editingReceipt.imageUrl);
                        setIsLightboxZoomed(false);
                      }}
                    >
                      <Maximize2 size={12} /> Full screen
                    </button>
                    <a href={editingReceipt.imageUrl} target="_blank" rel="noopener noreferrer" className={styles.photoAction}>
                      <ExternalLink size={12} /> Open full size
                    </a>
                  </>
                }
              />
            ) : (
              <div
                style={{
                  width: '100%',
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'var(--surface)',
                  borderRadius: '8px',
                  padding: '32px 16px',
                  border: '1px dashed var(--border-input)',
                  color: 'var(--text-3)',
                  textAlign: 'center',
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
              <div className={styles.segmented}>
                <button
                  className={`${styles.segmentBtn} ${!isIncome ? styles.segmentExpenseOn : ''}`}
                  type="button"
                  onClick={() => setEditFormData((prev) => ({ ...prev, type: 'EXPENSE' }))}
                >
                  Expense (−)
                </button>
                <button
                  className={`${styles.segmentBtn} ${isIncome ? styles.segmentIncomeOn : ''}`}
                  type="button"
                  onClick={() => setEditFormData((prev) => ({ ...prev, type: 'INCOME' }))}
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
                color: 'var(--text-3)',
                marginTop: '-6px',
                padding: '4px 8px',
                background: 'var(--surface-muted)',
                borderRadius: '6px',
                border: '1px solid var(--border)',
              }}
            >
              {formattedConverted}
            </div>

            {/* VAT amount & Vendor TIN */}
            <div className={styles.formRow}>
              <div>
                <label className={styles.formLabel}>VAT Amount</label>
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
                  <ShieldCheck size={12} color="#0F766E" style={{ display: 'inline', marginRight: '4px' }} />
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
                  className={`${styles.btnSecondary} ${styles.btnSmall}`}
                  type="button"
                  onClick={handleAddItem}
                >
                  <Plus size={11} /> Add Item
                </button>
              </div>

              <div
                style={{
                  border: '1.5px solid var(--border)',
                  borderRadius: '8px',
                  overflow: 'hidden',
                  background: 'var(--surface)',
                }}
              >
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                    <thead>
                      <tr style={{ background: 'var(--surface-muted)', color: 'var(--text-2)', borderBottom: '1px solid var(--border)' }}>
                        <th style={{ padding: '6px 10px', textAlign: 'left', fontWeight: 600 }}>Item Description</th>
                        <th style={{ padding: '6px 8px', textAlign: 'center', fontWeight: 600, width: '64px' }}>Qty</th>
                        <th style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 600, width: '85px' }}>Price</th>
                        <th style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 600, width: '90px' }}>Amount</th>
                        <th style={{ padding: '6px 6px', textAlign: 'center', width: '30px' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((it, idx) => (
                        <tr key={idx} style={{ borderBottom: '1px solid var(--surface-muted)' }}>
                          <td style={{ padding: '4px 8px' }}>
                            <input
                              type="text"
                              value={it.name || ''}
                              onChange={(e) => handleItemChange(idx, 'name', e.target.value)}
                              placeholder="e.g. ICE-LATTE"
                              style={{
                                width: '100%',
                                padding: '5px 8px',
                                border: '1px solid var(--border-strong)',
                                borderRadius: '5px',
                                fontSize: '12px',
                                color: 'var(--ink)',
                                background: 'var(--surface-subtle)',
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
                                border: '1px solid var(--border-strong)',
                                borderRadius: '5px',
                                fontSize: '12px',
                                color: 'var(--ink)',
                                background: 'var(--surface-subtle)',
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
                                border: '1px solid var(--border-strong)',
                                borderRadius: '5px',
                                fontSize: '12px',
                                color: 'var(--ink)',
                                background: 'var(--surface-subtle)',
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
                                border: '1px solid var(--border-strong)',
                                borderRadius: '5px',
                                fontSize: '12px',
                                fontWeight: 700,
                                color: 'var(--ink)',
                                background: 'var(--surface-subtle)',
                                outline: 'none',
                                boxSizing: 'border-box',
                              }}
                            />
                          </td>
                          <td style={{ padding: '4px 4px', textAlign: 'center' }}>
                            <button
                              className={`${styles.btnGhost} ${styles.btnIcon}`}
                              type="button"
                              onClick={() => handleRemoveItem(idx)}
                              title="Remove line item"
                              onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--danger)')}
                              onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-4)')}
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
                    background: 'var(--surface-muted)',
                    padding: '8px 12px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '8px',
                    fontSize: '11px',
                    color: 'var(--text-2)',
                    borderTop: '1px solid var(--border)',
                  }}
                >
                  <button
                    className={`${styles.btnLink}`}
                    type="button"
                    onClick={handleAddItem}
                  >
                    <Plus size={12} /> Add another line item
                  </button>
                  <ItemsTotalCheck
                    itemsSum={itemsSum}
                    total={editFormData.total}
                    currency={editFormData.currency}
                    onApplyItemsSum={(sum) => setEditFormData((prev) => ({ ...prev, total: String(sum) }))}
                  />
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
            style={{ margin: '0 20px 12px', padding: '10px 12px', borderRadius: '10px', background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', color: 'var(--brand-hover)', fontSize: '13px' }}
          >
            {actionError}
          </div>
        )}

        {/* Modal Footer */}
        <div className={styles.modalFooter} style={{ justifyContent: 'space-between' }}>
          <button
            className={`${styles.btnDanger}`}
            type="button"
            onClick={handleDeleteReceipt}
            disabled={isDeletingReceipt || isSavingEdit}
          >
            <Trash2 size={14} /> {isDeletingReceipt ? 'Deleting...' : 'Delete Receipt'}
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              className={`${styles.btnSecondary}`}
              type="button"
              onClick={handleCloseEditModal}
              disabled={isSavingEdit}
            >
              Close
            </button>

            {/* If pending and user is Owner: Show 1-click Approve and Reject */}
            {isPending && isOwner ? (
              <>
                <button
                  className={`${styles.btnDanger}`}
                  type="button"
                  onClick={handleReject}
                  disabled={isSavingEdit}
                >
                  <XCircle size={14} /> Reject
                </button>
                <button
                  className={`${styles.btnSuccess}`}
                  type="button"
                  onClick={handleSaveAndApproveReceipt}
                  disabled={isSavingEdit}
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
                className={`${styles.btnPrimary}`}
                type="button"
                onClick={() => handleSaveEditReceipt()}
                disabled={isSavingEdit}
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
