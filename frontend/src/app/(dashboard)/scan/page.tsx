'use client';

import React, { Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  Camera,
  Upload,
  CheckCircle2,
  Receipt,
  FileText,
  X,
  Loader2,
  ChevronLeft,
  AlertTriangle,
  CheckSquare,
  Car,
  Zap,
  ShoppingBag,
  Store,
  AlertCircle,
  TrendingUp,
  ArrowRight,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import styles from '@/app/page.module.css';

function ScanContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isReviewStep = searchParams.get('step') === 'review';

  const {
    stagedReceipts,
    handleAddFilesToStage,
    handleRemoveStaged,
    handleClearStaged,
    isBatchProcessing,
    batchProgress,
    handleProcessBatch,
    handleTriggerCamera,
    fileInputRef,
    mobileCameraInputRef,
    isMobileDevice,
    reviewForm,
    setReviewForm,
    handleApproveAndSave,
    workspaceSettings,
    exchangeRate,
    t,
  } = useWorkspace();

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  // Review step calculations
  const isAmountMissing = !reviewForm.total || parseFloat(reviewForm.total) === 0;
  const isVendorMissing = !reviewForm.vendor || reviewForm.vendor.trim() === '';
  const isTinMissing = workspaceSettings.flagMissingTin && (!reviewForm.vendorTin || reviewForm.vendorTin === '—');
  const fieldsNeedingCheckCount = (isAmountMissing ? 1 : 0) + (isVendorMissing ? 1 : 0) + (isTinMissing ? 1 : 0);
  const clearFieldsCount = 8 - fieldsNeedingCheckCount;

  if (isReviewStep) {
    return (
      <div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
          <div>
            <div
              style={{ fontSize: '11px', fontWeight: 700, color: '#8C8075', letterSpacing: '0.08em', marginBottom: '4px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
              onClick={() => router.push('/scan')}
            >
              <ChevronLeft size={13} /> BACK TO SCAN
            </div>
            <h2 style={{ fontFamily: 'var(--font-primary)', fontSize: '28px', fontWeight: 800, letterSpacing: '-0.02em', color: '#1F1916', margin: 0 }}>
              {t.reviewReceipt}
            </h2>
          </div>
          {fieldsNeedingCheckCount > 0 ? (
            <div className={styles.warningPrompt}>
              <AlertTriangle size={14} /> {fieldsNeedingCheckCount} {t.fieldsNeedCheck}
            </div>
          ) : (
            <div className={styles.warningPrompt} style={{ background: '#DCFCE7', color: '#166534', border: '1px solid #BBF7D0' }}>
              <CheckSquare size={14} /> All key fields verified
            </div>
          )}
        </div>

        <div className={styles.reviewScreenGrid}>
          <div className={styles.tornReceiptPaper}>
            {reviewForm.imageUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={reviewForm.imageUrl}
                alt={reviewForm.vendor || 'Scanned Receipt'}
                style={{ width: '100%', maxHeight: '440px', objectFit: 'contain' }}
                onError={(e) => {
                  const target = e.currentTarget;
                  if (target.src.includes('/uploads/') && !target.src.includes('/api/uploads/')) {
                    target.src = target.src.replace('/uploads/', '/api/uploads/');
                  }
                }}
              />
            ) : (
              <div style={{ padding: '60px 20px', textAlign: 'center', color: '#8C8075', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
                <Receipt size={48} color="#B45309" />
                <div style={{ fontWeight: 700, fontSize: '14px', color: '#1F1916' }}>Receipt Document</div>
                <div style={{ fontSize: '12px' }}>Review extracted receipt details on the right</div>
              </div>
            )}
          </div>

          <div className={styles.reviewFormCard}>
            <div className={styles.confidenceBanner}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span className={styles.confidenceScore}>{reviewForm.confidence}%</span>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 700 }}>Overall confidence</div>
                  <div style={{ fontSize: '11px', color: '#8C8075' }}>{clearFieldsCount} of 8 fields read clearly</div>
                </div>
              </div>
              {reviewForm.category.toLowerCase().includes('transport') ? (
                <Car size={20} color="#7A222B" />
              ) : reviewForm.category.toLowerCase().includes('util') ? (
                <Zap size={20} color="#7A222B" />
              ) : reviewForm.category.toLowerCase().includes('meal') ? (
                <ShoppingBag size={20} color="#7A222B" />
              ) : (
                <Store size={20} color="#7A222B" />
              )}
            </div>

            <div className={styles.formRow}>
              <div className={styles.formFieldGroup}>
                <label>Vendor</label>
                <input
                  className={styles.warmInput}
                  value={reviewForm.vendor}
                  placeholder="Vendor or merchant name"
                  onChange={(e) => setReviewForm({ ...reviewForm, vendor: e.target.value })}
                />
              </div>
              <div className={styles.formFieldGroup}>
                <label>Date</label>
                <input
                  className={styles.warmInput}
                  value={reviewForm.date}
                  placeholder="DD/MM/YYYY"
                  onChange={(e) => setReviewForm({ ...reviewForm, date: e.target.value })}
                />
              </div>
            </div>

            <div className={styles.formRow}>
              <div className={styles.formFieldGroup}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <label>Total amount</label>
                  {isAmountMissing && (
                    <span style={{ fontSize: '11px', color: '#D97706', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <AlertCircle size={12} /> Please enter amount
                    </span>
                  )}
                </div>
                <input
                  className={`${styles.warmInput} ${isAmountMissing ? styles.warmInputWarn : ''}`}
                  value={reviewForm.total}
                  placeholder="0.00"
                  onChange={(e) => {
                    const val = e.target.value;
                    const num = parseFloat(val) || 0;
                    const autoVat = Math.round(num * 0.0909);
                    setReviewForm({ ...reviewForm, total: val, vat: autoVat.toString() });
                  }}
                />
              </div>
              <div className={styles.formFieldGroup}>
                <label>Currency</label>
                <div className={styles.currencySegment}>
                  <button
                    type="button"
                    className={`${styles.currBtn} ${reviewForm.currency === 'KHR' ? styles.currBtnActive : ''}`}
                    onClick={() => setReviewForm({ ...reviewForm, currency: 'KHR' })}
                  >
                    KHR ៛
                  </button>
                  <button
                    type="button"
                    className={`${styles.currBtn} ${reviewForm.currency === 'USD' ? styles.currBtnActive : ''}`}
                    onClick={() => setReviewForm({ ...reviewForm, currency: 'USD' })}
                  >
                    USD $
                  </button>
                </div>
              </div>
            </div>

            {/* Live Dual Currency Conversion Banner */}
            {(() => {
              const numTotal = parseFloat(reviewForm.total) || 0;
              const isUsd = reviewForm.currency === 'USD';
              const converted = isUsd ? Math.round(numTotal * exchangeRate) : numTotal / exchangeRate;
              const formatted = isUsd
                ? `${converted.toLocaleString()} ៛ KHR`
                : `$${converted.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`;
              return (
                <div style={{ background: '#FAF7F2', border: '1px solid #EFE8DE', borderRadius: '10px', padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px', fontSize: '12px' }}>
                  <span style={{ color: '#7A222B', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <TrendingUp size={13} /> {isUsd ? `$${numTotal.toFixed(2)} USD` : `${Math.round(numTotal).toLocaleString()} ៛ KHR`}
                  </span>
                  <span style={{ color: '#8C8075', display: 'inline-flex', alignItems: 'center' }}>
                    <ArrowRight size={13} />
                  </span>
                  <span style={{ fontWeight: 800, color: '#1F1916' }}>
                    ≈ {formatted} <span style={{ fontSize: '11px', color: '#8C8075', fontWeight: 500 }}>(@ {exchangeRate.toLocaleString()} rate)</span>
                  </span>
                </div>
              );
            })()}

            <div className={styles.formRow}>
              <div className={styles.formFieldGroup}>
                <label>VAT (10% included)</label>
                <input
                  className={styles.warmInput}
                  value={reviewForm.vat}
                  placeholder="0"
                  onChange={(e) => setReviewForm({ ...reviewForm, vat: e.target.value })}
                />
              </div>
              <div className={styles.formFieldGroup}>
                <label>Vendor TIN</label>
                <input
                  className={styles.warmInput}
                  value={reviewForm.vendorTin}
                  placeholder="e.g. K001-100234567"
                  onChange={(e) => setReviewForm({ ...reviewForm, vendorTin: e.target.value })}
                />
              </div>
            </div>

            <div className={styles.formRow}>
              <div className={styles.formFieldGroup}>
                <label>Category</label>
                <select
                  className={styles.warmInput}
                  value={reviewForm.category}
                  onChange={(e) => setReviewForm({ ...reviewForm, category: e.target.value })}
                >
                  {workspaceSettings.expenseCodes.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>
              <div className={styles.formFieldGroup}>
                <label>Department</label>
                <select
                  className={styles.warmInput}
                  value={reviewForm.department}
                  onChange={(e) => setReviewForm({ ...reviewForm, department: e.target.value })}
                >
                  {workspaceSettings.departments.map((dept) => (
                    <option key={dept} value={dept}>{dept}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className={styles.formRow}>
              <div className={styles.formFieldGroup} style={{ flex: 1 }}>
                <label>Note</label>
                <input
                  className={styles.warmInput}
                  value={reviewForm.note}
                  placeholder="Purpose / description"
                  onChange={(e) => setReviewForm({ ...reviewForm, note: e.target.value })}
                />
              </div>
            </div>

            <div className={styles.reviewActionsRow}>
              <button
                type="button"
                className={styles.btnRetake}
                onClick={() => router.push('/scan')}
              >
                {t.retake}
              </button>
              <button
                type="button"
                className={styles.btnApproveReport}
                onClick={handleApproveAndSave}
              >
                {t.approveAddReport}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.batchScanContainer}>
      <div>
        <div style={{ fontSize: '11px', fontWeight: 700, color: '#8C8075', letterSpacing: '0.08em', marginBottom: '4px' }}>
          FAST NATIVE CAMERA &amp; MULTI-RECEIPT SCANNER
        </div>
        <h2 style={{ fontFamily: 'var(--font-primary)', fontSize: '28px', fontWeight: 800, letterSpacing: '-0.02em', color: '#1F1916', margin: 0 }}>
          {t.scanReceipt}
        </h2>
      </div>

      {/* Hidden File / Camera Inputs */}
      <input
        ref={mobileCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleAddFilesToStage(e.target.files);
            e.target.value = '';
          }
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,application/pdf"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleAddFilesToStage(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Batch Processing Overlay */}
      {isBatchProcessing && (
        <div className={styles.batchProcessingOverlay}>
          <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: '#FEF3C7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Loader2 size={26} color="#B45309" className={styles.spinning} />
          </div>
          <div>
            <div style={{ fontFamily: 'var(--font-primary)', fontSize: '18px', fontWeight: 800, color: '#1F1916' }}>
              Starting extraction for {batchProgress.total} receipt{batchProgress.total > 1 ? 's' : ''}...
            </div>
            <div style={{ fontSize: '13px', color: '#8C8075', marginTop: '4px' }}>
              Processing receipt {batchProgress.current} of {batchProgress.total}
            </div>
          </div>
          <div className={styles.batchProgressBarWrapper}>
            <div
              className={styles.batchProgressFill}
              style={{ width: `${Math.round((batchProgress.current / (batchProgress.total || 1)) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* 2-Column Split: Sources on Left, Tray on Right */}
      {!isBatchProcessing && (
        <div className={styles.scanLayoutSplit}>
          <div className={styles.scanSourcesColumn}>
            {/* Camera */}
            <div className={styles.nativeCameraCard} onClick={handleTriggerCamera}>
              <div className={styles.cameraIconBubble}>
                <Camera size={28} />
              </div>
              <div>
                <div className={styles.cameraCardTitle}>
                  {isMobileDevice ? 'Take Photo with Phone Camera' : 'Snap with Laptop / PC Webcam'}
                </div>
                <div className={styles.cameraCardDesc}>
                  {isMobileDevice
                    ? "Opens your phone's native camera immediately in full resolution with auto-focus and flash. Zero lag."
                    : "Use your computer's webcam to take clear receipt snapshots directly into your queue with alignment guide."}
                </div>
              </div>
              <button
                type="button"
                className={styles.btnCameraPrimary}
                onClick={(e) => {
                  e.stopPropagation();
                  handleTriggerCamera();
                }}
              >
                <Camera size={16} /> {isMobileDevice ? 'Open Camera & Snap' : 'Open Laptop Webcam'}
              </button>
            </div>

            {/* Gallery Upload */}
            <div className={styles.galleryCard} onClick={() => fileInputRef.current?.click()}>
              <div className={styles.galleryIconBubble}>
                <Upload size={28} />
              </div>
              <div>
                <div className={styles.galleryCardTitle}>Pick from Photos / Gallery</div>
                <div className={styles.galleryCardDesc}>
                  Select multiple receipt photos, KHQR payment screenshots, or PDF tax invoices from your device.
                </div>
              </div>
              <button
                type="button"
                className={styles.btnGallerySecondary}
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
              >
                <Upload size={16} /> Browse Multiple Files
              </button>
            </div>
          </div>

          {/* Captured Receipts Tray */}
          <div className={styles.scanTrayColumn}>
            <div className={styles.stagedTrayCard}>
              <div className={styles.stagedTrayHeader}>
                <div className={styles.stagedTrayTitle}>
                  <CheckCircle2 size={18} color="#15803D" />
                  <span>Captured Receipts Tray</span>
                  <span className={styles.stagedBadgeCount}>{stagedReceipts.length}</span>
                </div>
                {stagedReceipts.length > 0 && (
                  <button
                    type="button"
                    className={styles.btnClearStaged}
                    onClick={handleClearStaged}
                  >
                    Clear All ({stagedReceipts.length})
                  </button>
                )}
              </div>

              {stagedReceipts.length === 0 ? (
                <div className={styles.stagedEmptyCard}>
                  <div style={{ width: '56px', height: '56px', borderRadius: '50%', background: '#FBF7F0', border: '1px solid #EFE8DE', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Receipt size={26} color="#7A222B" />
                  </div>
                  <div className={styles.stagedEmptyTitle}>No Receipts in Queue Yet</div>
                  <div className={styles.stagedEmptySub}>
                    Snap photos with your camera or pick files on the left. Captured receipts will queue up here for one-click batch AI extraction!
                  </div>
                </div>
              ) : (
                <>
                  <div className={styles.stagedGrid}>
                    {stagedReceipts.map((item, idx) => (
                      <div key={item.id} className={styles.stagedThumbItem}>
                        <div className={styles.stagedThumbMedia}>
                          {item.previewUrl ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img src={item.previewUrl} alt={item.name} className={styles.stagedThumbImg} />
                          ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', color: '#7A222B' }}>
                              <FileText size={32} />
                              <span style={{ fontSize: '10px', fontWeight: 800 }}>PDF</span>
                            </div>
                          )}
                          <span className={styles.stagedThumbBadge}>#{idx + 1}</span>
                          <button
                            type="button"
                            className={styles.stagedThumbRemove}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveStaged(item.id);
                            }}
                            title="Remove photo"
                          >
                            <X size={14} />
                          </button>
                        </div>
                        <div className={styles.stagedThumbMeta}>
                          <div className={styles.stagedThumbName} title={item.name}>{item.name}</div>
                          <div>
                            <span className={styles.stagedThumbSize}>{formatFileSize(item.size)}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className={styles.stagedBottomActions}>
                    <div className={styles.stagedAddMoreRow}>
                      <button
                        type="button"
                        className={styles.btnSnapAnother}
                        onClick={handleTriggerCamera}
                      >
                        <Camera size={14} /> + Snap Another
                      </button>
                      <button
                        type="button"
                        className={styles.btnSnapAnother}
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <Upload size={14} /> + Add More
                      </button>
                    </div>

                    <button
                      type="button"
                      className={styles.btnExtractAll}
                      onClick={handleProcessBatch}
                      disabled={isBatchProcessing}
                    >
                      Extract all receipts
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ScanPage() {
  return (
    <Suspense fallback={<div className={styles.batchScanContainer} />}>
      <ScanContent />
    </Suspense>
  );
}

