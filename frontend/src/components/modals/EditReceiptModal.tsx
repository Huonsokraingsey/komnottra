'use client';

import React, { useState } from 'react';
import { useConfirm } from '@/context/ConfirmContext';
import {
  X,
  Camera,
  Trash2,
  Check,
  XCircle,
  ExternalLink,
  ShieldCheck,
  Loader2,
  Maximize2,
  RotateCcw,
} from 'lucide-react';
import { useUI } from '@/context/UIContext';
import { useCurrentUser } from '@/hooks/useSession';
import { useWorkspaceInfo } from '@/hooks/useWorkspaceSettings';
import { useDeleteReceipt, useReceiptDecision, useUpdateReceipt } from '@/hooks/useReceiptActions';
import { toIsoDate, formatDisplayDate } from '@/lib/dateUtils';
import { ReceiptLineItem } from '@/types';
import styles from '@/styles/dashboard.module.css';
import { ItemsTotalCheck } from '@/components/ItemsTotalCheck';
import { LineItemsEditor } from '@/components/LineItemsEditor';
import { ReceiptPhotoViewer } from '@/components/ReceiptPhotoViewer';
import { SupplierCheckPanel } from '@/components/SupplierCheck';
import { ShopName } from '@/components/ShopName';

export function EditReceiptModal() {
  const { currentUser } = useCurrentUser();
  const { workspaceSettings } = useWorkspaceInfo();
  const { editingReceipt, handleCloseEditModal, editFormData, setEditFormData, setFullscreenPhotoUrl, setIsLightboxZoomed, setSettingsNotice } = useUI();
  const confirm = useConfirm();

  const updateReceipt = useUpdateReceipt();
  const decision = useReceiptDecision();
  const deleteReceipt = useDeleteReceipt();
  const [actionError, setActionError] = useState<string>('');
  // Which page of the receipt's photos is shown (back to page 1 for another receipt).
  const [page, setPage] = useState({ receiptId: '', index: 0 });
  const isSavingEdit = updateReceipt.isPending || decision.isPending;
  const isDeletingReceipt = deleteReceipt.isPending;

  if (!editingReceipt) return null;

  const photos = editingReceipt.photos ?? [];
  const pageIndex = page.receiptId === editingReceipt.id ? Math.min(page.index, Math.max(0, photos.length - 1)) : 0;
  const photo = photos[pageIndex];

  // The form's values, in the shape the backend expects. A blank box is saved empty.
  const formChanges = () => ({
    payee: editFormData.payee.trim(),
    receiptNo: editFormData.receiptNo.trim(),
    date: toIsoDate(editFormData.date) || editFormData.date || new Date().toISOString().split('T')[0],
    total: parseFloat(String(editFormData.total)) || 0,
    currency: editFormData.currency,
    vat: parseFloat(String(editFormData.vat)) || 0,
    vendorTin: editFormData.vendorTin.trim(),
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

  // A receipt that's been decided: decide it the other way, or send it back to waiting.
  // Taking one out of Approved asks first, since it leaves the reports and exports.
  const handleChangeDecision = async (action: 'reject' | 'pending') => {
    if (editingReceipt.status === 'APPROVED') {
      const ok = await confirm(
        action === 'reject'
          ? {
              title: 'Reject this approved receipt?',
              message: 'It comes out of the reports and exports. Whoever sent it can see it was rejected.',
              confirmLabel: 'Reject',
              tone: 'danger',
            }
          : {
              title: 'Move this receipt back to waiting?',
              message: 'It comes out of the reports and exports until it is approved again.',
              confirmLabel: 'Move back',
            },
      );
      if (!ok) return;
    }
    decision.mutate(
      { id: editingReceipt.id, action },
      {
        onSuccess: () => done(action === 'reject' ? 'Receipt rejected.' : 'Receipt moved back to waiting.'),
        onError: failed,
      },
    );
  };

  const handleDeleteReceipt = async () => {
    const ok = await confirm({
      title: 'Delete this receipt?',
      message: `${editingReceipt.payee || 'This receipt'} will be deleted for everyone. This can't be undone.`,
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    deleteReceipt.mutate(editingReceipt.id, {
      onSuccess: () => done('Receipt deleted successfully.'),
      onError: failed,
    });
  };

  // Owner actions (approve, edit, change settings) are off in a locked workspace: view and export only.
  const isOwner = currentUser?.role === 'OWNER' && !currentUser?.workspaceLocked;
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
        editFormData.expenseCode, // kept if it was set before the list changed
      ].filter(Boolean)
    )
  ) as string[];

  const allDepartments = Array.from(
    new Set(
      [
        ...(workspaceSettings.departments || []),
        editFormData.department, // kept if it was set before the list changed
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
            <div className={styles.modalTitle}>
              <ShopName name={editFormData.payee} />
            </div>
            <div className={styles.modalMeta}>
              <span className={isIncome ? styles.metaIncome : styles.metaExpense}>{isIncome ? 'Income' : 'Expense'}</span>
              <span>·</span>
              {editFormData.receiptNo.trim() && (
                <>
                  <span>Receipt #{editFormData.receiptNo.trim()}</span>
                  <span>·</span>
                </>
              )}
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
            {photo ? (
              <ReceiptPhotoViewer
                src={photo.url}
                alt={editFormData.payee || 'Receipt Image'}
                rotation={photo.rotation || 0}
                pages={{
                  index: pageIndex,
                  count: photos.length,
                  onChange: (index) => setPage({ receiptId: editingReceipt.id, index }),
                }}
                actions={
                  <>
                    <button
                      type="button"
                      className={styles.photoAction}
                      onClick={() => {
                        setFullscreenPhotoUrl(photo.url);
                        setIsLightboxZoomed(false);
                      }}
                    >
                      <Maximize2 size={12} /> Full screen
                    </button>
                    <a href={photo.url} target="_blank" rel="noopener noreferrer" className={styles.photoAction}>
                      <ExternalLink size={12} /> Open full size
                    </a>
                  </>
                }
              />
            ) : (
              <div className={styles.noPhoto}>
                <Camera size={32} color="#8C8075" />
                <div>No image preview</div>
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
            <div className={styles.convertHint}>{formattedConverted}</div>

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
                  <ShieldCheck size={12} color="#0F766E" className={styles.labelIcon} />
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

            {/* Supplier check through CamDX (runs again when the TIN or shop name is saved) */}
            <SupplierCheckPanel receiptId={editingReceipt.id} check={editingReceipt.supplierCheck} />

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

            <LineItemsEditor
              items={items}
              onItemChange={handleItemChange}
              onAdd={handleAddItem}
              onRemove={handleRemoveItem}
              footer={
                <ItemsTotalCheck
                  itemsSum={itemsSum}
                  total={editFormData.total}
                  currency={editFormData.currency}
                  onApplyItemsSum={(sum) => setEditFormData((prev) => ({ ...prev, total: String(sum) }))}
                />
              }
            />

            {/* Description: what the receipt was for. Used in the GDT report when there are no items. */}
            <div className={styles.descriptionField}>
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
          <div role="alert" className={styles.formError}>
            {actionError}
          </div>
        )}

        {/* Modal Footer */}
        <div className={styles.modalFooter}>
          <button
            className={`${styles.btnDanger}`}
            type="button"
            onClick={handleDeleteReceipt}
            disabled={isDeletingReceipt || isSavingEdit}
          >
            <Trash2 size={14} /> {isDeletingReceipt ? 'Deleting...' : 'Delete Receipt'}
          </button>

          <div className={styles.modalFooterGroup}>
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
                      <Loader2 size={14} className={styles.spin} /> Approving...
                    </>
                  ) : (
                    <>
                      <Check size={14} /> Approve
                    </>
                  )}
                </button>
              </>
            ) : isOwner ? (
              <>
              {/* Already decided: change the decision, or send it back to waiting */}
              <button
                className={styles.btnSecondary}
                type="button"
                onClick={() => handleChangeDecision('pending')}
                disabled={isSavingEdit}
                title="Approve or reject it again later"
              >
                <RotateCcw size={14} /> Back to waiting
              </button>
              {editingReceipt.status === 'APPROVED' ? (
                <button
                  className={styles.btnDanger}
                  type="button"
                  onClick={() => handleChangeDecision('reject')}
                  disabled={isSavingEdit}
                >
                  <XCircle size={14} /> Reject
                </button>
              ) : (
                <button
                  className={styles.btnSuccess}
                  type="button"
                  onClick={handleSaveAndApproveReceipt}
                  disabled={isSavingEdit}
                >
                  <Check size={14} /> Approve
                </button>
              )}
              <button
                className={`${styles.btnPrimary}`}
                type="button"
                onClick={() => handleSaveEditReceipt()}
                disabled={isSavingEdit}
              >
                {isSavingEdit ? (
                  <>
                    <Loader2 size={14} className={styles.spin} /> Saving...
                  </>
                ) : (
                  <>
                    <Check size={14} /> Save Corrections
                  </>
                )}
              </button>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

export default EditReceiptModal;
