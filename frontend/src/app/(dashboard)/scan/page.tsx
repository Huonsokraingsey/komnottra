'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Camera,
  Upload,
  CheckCircle2,
  Trash2,
  ExternalLink,
  X,
  Check,
  Loader2,
  ShieldCheck,
  RotateCw,
  AlertTriangle,
} from 'lucide-react';
import { useCamera } from '@/context/CameraContext';
import { useUI } from '@/context/UIContext';
import { useDraftActions, useDrafts } from '@/hooks/useDrafts';
import { useTray, useTrayActions } from '@/hooks/useTray';
import { ScanTray } from '@/components/scan/ScanTray';
import { useConfirm } from '@/context/ConfirmContext';
import { useWorkspaceLocked } from '@/hooks/useSession';
import { useWorkspaceInfo } from '@/hooks/useWorkspaceSettings';
import { toIsoDate, formatDisplayDate } from '@/lib/dateUtils';
import { usePlanUsage, receiptsLeft, formatResetDate } from '@/lib/usePlanUsage';
import type { DraftReceipt, ReceiptLineItem } from '@/types';
import styles from '@/styles/dashboard.module.css';
import { ItemsTotalCheck } from '@/components/ItemsTotalCheck';
import { LineItemsEditor } from '@/components/LineItemsEditor';
import { ReceiptPhotoViewer } from '@/components/ReceiptPhotoViewer';
import { ShopName, shopLabel } from '@/components/ShopName';
import { SupplierCheckPanel, SupplierCheckTag } from '@/components/SupplierCheck';
import pageStyles from '@/app/page.module.css';
import { CONTACT_EMAIL } from '@/lib/contact';

/** A read receipt waiting to be submitted: saved on the server as a draft (see useDrafts). */
type StagedScanCard = DraftReceipt;

function StagedCardEditModal({
  item,
  categories,
  departments,
  exchangeRate,
  onSave,
  onDelete,
  onClose,
}: {
  item: StagedScanCard;
  categories: string[];
  departments: string[];
  exchangeRate: number;
  onSave: (updated: StagedScanCard) => void;
  onDelete: (id: string) => void;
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

  // Which page is shown; Rotate turns just that page.
  const [page, setPage] = useState(0);
  const photos = form.photos || [];
  const photo = photos[Math.min(page, Math.max(0, photos.length - 1))];

  const handleRotate = () => {
    if (!photo) return;
    setForm((prev) => ({
      ...prev,
      photos: prev.photos.map((p) => (p.id === photo.id ? { ...p, rotation: ((p.rotation || 0) + 90) % 360 } : p)),
    }));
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
      [...(categories || []), form.category].filter(Boolean) // the workspace's list, plus what the AI picked
    )
  ) as string[];

  const allDepartments = Array.from(
    new Set(
      [...(departments || []), form.department].filter(Boolean)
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
          <div className={styles.modalTitleBlock}>
            <div className={styles.modalTitle}>
              <ShopName name={form.payee} />
            </div>
            <div className={styles.modalMeta}>
              <span className={isIncome ? styles.metaIncome : styles.metaExpense}>{isIncome ? 'Income' : 'Expense'}</span>
              <span>·</span>
              {form.receiptNo?.trim() && (
                <>
                  <span>Receipt #{form.receiptNo.trim()}</span>
                  <span>·</span>
                </>
              )}
              <span>{formatDisplayDate(form.date)}</span>
              <span>·</span>
              <span className={styles.metaPending}>Not submitted yet</span>
            </div>
          </div>

          <button
            className={`${styles.btnGhost} ${styles.btnIcon}`}
            type="button"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        {/* 2-Block Body */}
        <div className={styles.modalBody}>
          {/* Block 1: Receipt Photo Preview */}
          <div className={styles.modalImageBlock}>
            {photo ? (
              <ReceiptPhotoViewer
                src={photo.url}
                alt={shopLabel(form.payee)}
                rotation={photo.rotation || 0}
                pages={{ index: Math.min(page, photos.length - 1), count: photos.length, onChange: setPage }}
                actions={
                  <>
                    <button type="button" onClick={handleRotate} className={styles.photoAction} title="Rotate 90° clockwise">
                      <RotateCw size={12} /> Rotate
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

          {/* Block 2: Editable Fields Form */}
          <div className={styles.modalFormBlock}>
            {/* Transaction Type */}
            <div>
              <label className={styles.formLabel}>Transaction Type</label>
              <div className={styles.segmented}>
                <button
                  className={`${styles.segmentBtn} ${!isIncome ? styles.segmentExpenseOn : ''}`}
                  type="button"
                  onClick={() => handleFieldChange('type', 'EXPENSE')}
                >
                  Expense (−)
                </button>
                <button
                  className={`${styles.segmentBtn} ${isIncome ? styles.segmentIncomeOn : ''}`}
                  type="button"
                  onClick={() => handleFieldChange('type', 'INCOME')}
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
            <div className={styles.convertHint}>{formattedConverted}</div>

            {/* VAT amount & Vendor TIN */}
            <div className={styles.formRow}>
              <div>
                <label className={styles.formLabel}>VAT Amount</label>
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
                  <ShieldCheck size={12} color="#0F766E" className={styles.labelIcon} />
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

            {/* Supplier check through CamDX (runs again when the TIN or shop name is saved) */}
            <SupplierCheckPanel receiptId={item.id} check={item.supplierCheck} />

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

            <LineItemsEditor
              items={form.items || []}
              onItemChange={handleItemChange}
              onAdd={handleAddItem}
              onRemove={handleRemoveItem}
              footer={
                <ItemsTotalCheck
                  itemsSum={itemsSum}
                  total={form.total}
                  currency={form.currency}
                  onApplyItemsSum={(sum) => handleFieldChange('total', sum)}
                />
              }
            />

            {/* Description: what the receipt was for. Used in the GDT report when there are no items. */}
            <div className={styles.descriptionField}>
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
        <div className={styles.modalFooter}>
          <button
            className={`${styles.btnDanger}`}
            type="button"
            onClick={() => onDelete(form.id)}
          >
            <Trash2 size={14} /> Remove Receipt
          </button>

          <div className={styles.modalFooterGroup}>
            <button
              className={`${styles.btnSecondary}`}
              type="button"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              className={`${styles.btnPrimary}`}
              type="button"
              onClick={handleSave}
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
  const { workspaceSettings } = useWorkspaceInfo();
  const { setSettingsNotice } = useUI();
  const { handleTriggerCamera, fileInputRef, mobileCameraInputRef, webcamHandoff, clearWebcamHandoff } = useCamera();

  const exchangeRate = workspaceSettings.exchangeRate || 4100;
  const isUsd = workspaceSettings.baseCurrency === 'USD';

  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [scanStepText, setScanStepText] = useState<string>('');
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [scanError, setScanError] = useState<string>('');

  // Scanned receipts not submitted yet: saved on the server as drafts, so they're still
  // here after leaving the page, refreshing, or on another device.
  const { drafts: stagedCards } = useDrafts();
  // Photos uploaded but not read yet (private to you, saved on the server).
  const { stacks: trayStacks } = useTray();
  const trayActions = useTrayActions();
  const { added: draftAdded, update: updateDraft, discard: discardDrafts, submit: submitDrafts } = useDraftActions();
  const isSubmitting = submitDrafts.isPending;
  const [activeCardForModal, setActiveCardForModal] = useState<StagedScanCard | null>(null);

  // Monthly receipts from the workspace owner's plan (shared by all their workspaces)
  const { usage, refresh: refreshUsage } = usePlanUsage();
  const isLocked = useWorkspaceLocked();
  const [limitMessage, setLimitMessage] = useState<string>('');
  const left = receiptsLeft(usage);
  const lowWarning =
    usage && usage.receiptsLimit !== null && left !== null && left > 0 && left <= Math.max(1, Math.ceil(usage.receiptsLimit * 0.2));

  const clearFileInputs = () => {
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (mobileCameraInputRef.current) mobileCameraInputRef.current.value = '';
  };

  const waitText = (seconds: number | undefined) => {
    const wait = Number(seconds) || 60;
    return wait < 60 ? `${wait} seconds` : `${Math.ceil(wait / 60)} minute${wait >= 120 ? 's' : ''}`;
  };

  // Photos go into the tray first: saved, but not read or counted until Read is pressed.
  const processFiles = async (files: File[]) => {
    if (!files || files.length === 0) return;

    // Locked workspace: don't upload anything (the backend would refuse anyway).
    if (isLocked) {
      setLimitMessage("This workspace is locked, so new receipts can't be added here.");
      clearFileInputs();
      return;
    }

    setLimitMessage('');
    setScanError('');
    setIsScanning(true);

    const total = files.length;
    const failed: string[] = [];
    let stoppedAt = -1;
    let stopMessage = '';

    for (let i = 0; i < total; i++) {
      setScanStepText(total > 1 ? `Uploading ${i + 1} of ${total}...` : 'Uploading photo...');
      const result = await trayActions.upload(files[i]);
      if (result.ok) continue;
      const { problem } = result;
      if (problem.limitReached || problem.status === 429) {
        // Locked meanwhile, or uploading too fast: stop here; nothing was saved for this photo.
        stoppedAt = i;
        stopMessage =
          problem.status === 429
            ? `You're uploading too fast. Please wait ${waitText(problem.retryAfter)}, then upload the rest.`
            : problem.error;
        break;
      }
      failed.push(problem.error);
    }

    setIsScanning(false);
    setScanStepText('');

    if (stoppedAt >= 0) {
      setLimitMessage(total > 1 ? `Uploaded ${stoppedAt} of ${total} photos. ${stopMessage}` : stopMessage);
    }
    if (failed.length > 0) {
      const photos = failed.length === 1 ? '1 photo' : `${failed.length} photos`;
      setScanError(`We couldn't upload ${photos} (${failed[0]}). Please try again.`);
    }
    clearFileInputs();
  };

  // Reads stacks one by one, each as one receipt. Every page counts toward the plan, and
  // a stack is only read if there's room for all its pages; a failed read counts nothing
  // and leaves the photos in the tray.
  const readStacks = async (stackIds: string[]) => {
    const queue = stackIds
      .map((id) => trayStacks.find((s) => s.id === id))
      .filter((s): s is NonNullable<typeof s> => !!s);
    if (queue.length === 0) return;

    if (isLocked) {
      setLimitMessage("This workspace is locked, so new receipts can't be added here.");
      return;
    }
    const firstPages = queue[0].photos.length;
    if (usage && left !== null && left < firstPages) {
      setLimitMessage(
        left === 0
          ? `All ${usage.receiptsLimit} receipts on the ${usage.planName} plan have been used this billing period. ` +
              `Reading resumes on ${formatResetDate(usage.resetsOn)}.`
          : `This receipt has ${firstPages} pages, but only ${left} receipt${left === 1 ? ' is' : 's are'} left this billing period, ` +
              'and every page counts. Remove a page, or upgrade.'
      );
      return;
    }

    setLimitMessage('');
    setScanError('');
    setIsScanning(true);

    const total = queue.length;
    const failed: string[] = [];
    let done = 0;
    let stopMessage = '';

    for (let i = 0; i < total; i++) {
      setScanStepText(total > 1 ? `Reading ${i + 1} of ${total}...` : 'Reading receipt...');
      const result = await trayActions.read(queue[i].id);
      if (result.ok) {
        draftAdded(result.value); // already saved as your draft
        done++;
        continue;
      }
      const { problem } = result;
      if (problem.limitReached || problem.status === 429) {
        stopMessage =
          problem.status === 429
            ? `You're reading too fast. Please wait ${waitText(problem.retryAfter)}, then read the rest.`
            : problem.error;
        break;
      }
      failed.push(problem.error);
    }

    setIsScanning(false);
    setScanStepText('');

    if (stopMessage) {
      setLimitMessage(total > 1 ? `Read ${done} of ${total} receipts. ${stopMessage}` : stopMessage);
    }
    if (failed.length > 0) {
      const receipts = failed.length === 1 ? '1 receipt' : `${failed.length} receipts`;
      setScanError(`We couldn't read ${receipts} (${failed[0]}). They weren't counted and are still in the tray.`);
    }
    refreshUsage();
    trayActions.reload();
  };

  // Desktop webcam: photos arrive here when "Scan" is pressed in the camera pop-up,
  // and go into the tray like uploaded files.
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
    updateDraft.mutate(updated, { onError: (err) => setScanError(`Your changes weren't saved: ${err.message}`) });
    setActiveCardForModal(null);
  };

  const handleDeleteCard = (id: string) => {
    discardDrafts.mutate([id]);
    if (activeCardForModal?.id === id) {
      setActiveCardForModal(null);
    }
  };

  const confirm = useConfirm();
  const handleClearAll = async () => {
    const n = stagedCards.length;
    const ok = await confirm({
      title: n === 1 ? 'Remove this scanned receipt?' : `Remove all ${n} scanned receipts?`,
      message: "They've already counted toward your plan's receipts, so scanning them again counts again.",
      confirmLabel: n === 1 ? 'Remove' : `Remove ${n}`,
      tone: 'danger',
    });
    if (ok) discardDrafts.mutate(stagedCards.map((c) => c.id));
  };

  // Sends every draft to the Approvals queue (they're already saved, with any edits).
  const handleSubmitAll = () => {
    if (stagedCards.length === 0 || isSubmitting || updateDraft.isPending) return;
    setScanError('');
    submitDrafts.mutate(
      stagedCards.map((c) => c.id),
      {
        onSuccess: (count) => {
          setSettingsNotice(`Submitted ${count} receipt${count === 1 ? '' : 's'} for approval.`);
          router.push('/approvals');
        },
        onError: (err) => setScanError(err.message),
      }
    );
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

  // Show the batch total in the receipts' own currency when they all share one,
  // so the bar matches the cards; otherwise use the workspace's base currency.
  const batchCurrencies = new Set(stagedCards.map((c) => (c.currency === 'USD' ? 'USD' : 'KHR')));
  const barUsd = batchCurrencies.size === 1 ? batchCurrencies.has('USD') : isUsd;

  return (
    <div className={styles.scanPage}>
      {/* Hidden File & Camera Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className={styles.hiddenInput}
        onChange={handleFileChange}
      />
      <input
        ref={mobileCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className={styles.hiddenInput}
        onChange={handleFileChange}
      />

      {/* Top Header */}
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>
            {trayStacks.length > 0
              ? 'Read your receipts'
              : stagedCards.length > 0
                ? `Review receipts (${stagedCards.length})`
                : 'Scan & Upload Receipts'}
          </h1>
          <p className={styles.pageSubtitle}>
            {trayStacks.length > 0
              ? 'Put the pages of each receipt together, then press Read.'
              : stagedCards.length > 0
                ? 'Check each receipt, then submit them for approval.'
                : 'Upload photos of receipts, invoices or KHQR payment screenshots. Nothing is read until you press Read.'}
          </p>
        </div>
      </div>

      {limitMessage && (
        <div className={pageStyles.onboardingError} role="alert">
          <AlertTriangle size={16} />
          <span>
            {limitMessage}{' '}
            {usage?.isPlanOwner && usage.billing?.onlinePayment ? (
              <Link href="/settings#plan">Upgrade your plan</Link>
            ) : usage?.isPlanOwner ? (
              <>
                Contact <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> to upgrade.
              </>
            ) : (
              'Ask the workspace owner to upgrade.'
            )}
          </span>
        </div>
      )}
      {scanError && (
        <div className={pageStyles.onboardingError} role="alert">
          <AlertTriangle size={16} />
          <span>{scanError}</span>
        </div>
      )}
      {!limitMessage && lowWarning && usage && (
        <div className={pageStyles.reportsWarning} role="status" style={{ marginBottom: 0 }}>
          <AlertTriangle size={18} />
          <span>
            <b>{left} receipt{left === 1 ? '' : 's'} left this period</b> on the {usage.planName} plan
            {usage.workspacesUsed > 1 ? ', shared with the owner’s other workspaces' : ''}. It resets on{' '}
            {formatResetDate(usage.resetsOn)}.
          </span>
        </div>
      )}

      {/* Centered Action Buttons once there are photos or drafts */}
      {(stagedCards.length > 0 || trayStacks.length > 0) && (
        <div className={styles.scanMoreActions}>
          <button
            className={`${styles.btnSecondary}`}
            type="button"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={15} /> Upload More
          </button>
          <button
            className={`${styles.btnSecondary}`}
            type="button"
            onClick={handleTriggerCamera}
          >
            <Camera size={15} /> Capture Photo
          </button>
        </div>
      )}

      {/* Extraction In-Progress Banner */}
      {isScanning && (
        <div className={styles.scanProgress}>
          <Loader2 size={20} className={styles.spin} />
          <span>{scanStepText || 'Processing receipt images with AI OCR...'}</span>
        </div>
      )}

      {/* Initial Upload Options (shown when there's nothing yet) */}
      {stagedCards.length === 0 && trayStacks.length === 0 && !isScanning && (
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
              Select several receipt photos or KHQR screenshots at once. Drag &amp; drop supported.
            </div>
          </div>

          {/* Option 2: Camera Capture */}
          <div className={styles.scanOptionCard} onClick={handleTriggerCamera}>
            <div className={`${styles.scanOptionIconWrapper} ${styles.scanOptionIconCapture}`}>
              <Camera size={32} />
            </div>
            <div className={styles.scanOptionTitle}>Capture with Camera</div>
            <div className={styles.scanOptionDesc}>
              Open your camera or webcam and take a clear photo of each page.
            </div>
          </div>
        </div>
      )}

      {/* Photos not read yet */}
      {trayStacks.length > 0 && (
        <ScanTray stacks={trayStacks} busy={isScanning} onRead={readStacks} onProblem={setScanError} />
      )}

      {/* Read receipts to check, then submit */}
      {stagedCards.length > 0 && trayStacks.length > 0 && (
        <h2 className={styles.sectionTitle}>Read, ready to check ({stagedCards.length})</h2>
      )}
      {stagedCards.length > 0 && (
        <div className={styles.batchGrid}>
          {stagedCards.map((card, idx) => {
            const isCardIncome = card.type === 'INCOME';
            const cardTotalNum = Math.abs(card.total || 0);
            const cardIsUsd = card.currency === 'USD';
            const cardFormatted = cardIsUsd
              ? `${isCardIncome ? '+' : '−'}$${cardTotalNum.toFixed(2)}`
              : `${isCardIncome ? '+' : '−'}${Math.round(cardTotalNum).toLocaleString()} ៛`;

            return (
              <div
                key={card.id}
                className={styles.batchCard}
                onClick={() => setActiveCardForModal(card)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveCardForModal(card);
                  }
                }}
                aria-label={`Review ${shopLabel(card.payee)}`}
              >
                {/* Photo fills the top of the card */}
                <div className={styles.batchCardImgWrapper}>
                  <button
                    type="button"
                    className={styles.batchCardDelete}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteCard(card.id);
                    }}
                    title="Remove receipt"
                    aria-label="Remove receipt"
                  >
                    <Trash2 size={14} />
                  </button>
                  {card.photos.length > 1 && <span className={styles.pageCountBadge}>{card.photos.length} pages</span>}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={card.photos[0]?.url}
                    alt={shopLabel(card.payee)}
                    className={styles.batchCardImg}
                    style={card.photos[0]?.rotation ? { transform: `rotate(${card.photos[0].rotation}deg)` } : undefined}
                    onError={(e) => {
                      const target = e.currentTarget;
                      if (target.src.includes('/uploads/') && !target.src.includes('/api/uploads/')) {
                        target.src = target.src.replace('/uploads/', '/api/uploads/');
                      }
                    }}
                  />
                </div>

                {/* Name + amount, then plain details */}
                <div className={styles.batchCardBody}>
                  <div className={styles.batchCardTop}>
                    <span className={styles.batchCardName}>
                      <ShopName name={card.payee} />
                    </span>
                    <span className={isCardIncome ? styles.batchCardAmountIncome : styles.batchCardAmountExpense}>
                      {cardFormatted}
                    </span>
                  </div>
                  <div className={styles.batchCardMeta}>
                    {formatDisplayDate(card.date)}
                    {card.receiptNo?.trim() ? ` · #${card.receiptNo.trim()}` : ''}
                  </div>
                  <div className={styles.batchCardMeta}>
                    {[
                      card.items && card.items.length > 0
                        ? `${card.items.length} item${card.items.length === 1 ? '' : 's'}`
                        : null,
                      card.vat > 0 ? 'VAT' : null,
                      card.vendorTin?.trim() ? 'TIN' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    {card.supplierCheck && (
                      <>
                        {' '}
                        <SupplierCheckTag check={card.supplierCheck} />
                      </>
                    )}
                    {card.isReviewed && (
                      <span className={styles.batchCardReviewed}>
                        {' · '}
                        <Check size={12} strokeWidth={3} className={styles.inlineIcon} aria-hidden="true" /> Reviewed
                      </span>
                    )}
                  </div>

                  {card.warning && !card.isReviewed && (
                    <div role="note" className={styles.batchCardWarning}>
                      {card.warning}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Batch Summary Bar at Bottom */}
      {stagedCards.length > 0 && (
        <div className={styles.batchBar}>
          {/* Summary Breakdown (Total Expenses vs Total Income) */}
          <div className={styles.batchTotals}>
            {/* Expenses */}
            <div>
              <div className={`${styles.batchTotalLabel} ${styles.toneDanger}`}>
                Total Expenses ({stagedCards.filter((c) => c.type !== 'INCOME').length})
              </div>
              <div className={styles.batchTotalRow}>
                <span className={`${styles.batchTotalValue} ${styles.toneDanger}`}>
                  {barUsd
                    ? `−$${totalExpenseUsd.toFixed(2)}`
                    : `−${Math.round(totalExpenseKhr).toLocaleString()} ៛`}
                </span>
                <span className={styles.batchTotalAlt}>
                  ({barUsd ? `≈ ${Math.round(totalExpenseKhr).toLocaleString()} ៛` : `≈ $${totalExpenseUsd.toFixed(2)}`})
                </span>
              </div>
            </div>

            {/* Income (if any) */}
            {totalIncomeUsd > 0 && (
              <div className={styles.batchTotalIncome}>
                <div className={`${styles.batchTotalLabel} ${styles.toneTeal}`}>
                  Total Income ({stagedCards.filter((c) => c.type === 'INCOME').length})
                </div>
                <div className={styles.batchTotalRow}>
                  <span className={`${styles.batchTotalValue} ${styles.toneTeal}`}>
                    {barUsd
                      ? `+$${totalIncomeUsd.toFixed(2)}`
                      : `+${Math.round(totalIncomeKhr).toLocaleString()} ៛`}
                  </span>
                  <span className={styles.batchTotalAlt}>
                    ({barUsd ? `≈ ${Math.round(totalIncomeKhr).toLocaleString()} ៛` : `≈ $${totalIncomeUsd.toFixed(2)}`})
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Submit Actions */}
          <div className={styles.batchBarActions}>
            <button
              className={`${styles.btnSecondary}`}
              type="button"
              onClick={handleClearAll}
              disabled={isSubmitting || discardDrafts.isPending}
            >
              Clear All
            </button>
            <button
              className={`${styles.btnPrimary}`}
              type="button"
              onClick={handleSubmitAll}
              disabled={isSubmitting || updateDraft.isPending}
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={16} className={styles.spin} /> Submitting...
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
          onClose={() => setActiveCardForModal(null)}
        />
      )}
    </div>
  );
}

export default function ScanPage() {
  return (
    <Suspense fallback={<div className={styles.scanLoading}>Loading scanner...</div>}>
      <ScanContent />
    </Suspense>
  );
}
