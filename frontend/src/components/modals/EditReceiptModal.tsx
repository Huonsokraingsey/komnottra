'use client';

import React from 'react';
import {
  Receipt,
  X,
  SplitSquareVertical,
  Camera,
  Edit3,
  Maximize2,
  ExternalLink,
  Lightbulb,
  ArrowRight,
  TrendingUp,
  Trash2,
  Save,
  Loader2,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import styles from '@/app/page.module.css';

export function EditReceiptModal() {
  const {
    editingReceipt,
    handleCloseEditModal,
    modalMobileTab,
    setModalMobileTab,
    setFullscreenPhotoUrl,
    setIsLightboxZoomed,
    handleSaveEditReceipt,
    editFormData,
    setEditFormData,
    workspaceSettings,
    handleDeleteReceipt,
    isDeletingReceipt,
    isSavingEdit,
  } = useWorkspace();

  if (!editingReceipt) return null;

  return (
    <div className={styles.editReceiptModalBackdrop} onClick={handleCloseEditModal}>
      <div className={styles.editReceiptModalContent} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className={styles.editReceiptModalHeader}>
          <div className={styles.editReceiptModalTitle}>
            <Receipt size={20} color="#7A222B" />
            <span>Inspect &amp; Edit Receipt</span>
            {editingReceipt.receiptNo && editingReceipt.receiptNo !== '—' && (
              <span style={{ fontSize: '13px', fontWeight: 600, color: '#8C8075' }}>
                (#{editingReceipt.receiptNo})
              </span>
            )}
          </div>
          <button
            type="button"
            className={styles.editReceiptModalClose}
            onClick={handleCloseEditModal}
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Mobile Segmented Tab Bar */}
        <div className={styles.modalMobileTabBar}>
          <button
            type="button"
            className={`${styles.modalMobileTabBtn} ${modalMobileTab === 'both' ? styles.modalMobileTabBtnActive : ''}`}
            onClick={() => setModalMobileTab('both')}
          >
            <SplitSquareVertical size={13} /> Both
          </button>
          <button
            type="button"
            className={`${styles.modalMobileTabBtn} ${modalMobileTab === 'photo' ? styles.modalMobileTabBtnActive : ''}`}
            onClick={() => setModalMobileTab('photo')}
          >
            <Camera size={13} /> Photo
          </button>
          <button
            type="button"
            className={`${styles.modalMobileTabBtn} ${modalMobileTab === 'form' ? styles.modalMobileTabBtnActive : ''}`}
            onClick={() => setModalMobileTab('form')}
          >
            <Edit3 size={13} /> Details
          </button>
        </div>

        {/* Body: Split View (Image on left, Form on right) */}
        <form onSubmit={handleSaveEditReceipt} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, margin: 0 }}>
          <div className={styles.editReceiptModalBody}>
            {/* Left: Receipt Image Preview */}
            {(modalMobileTab === 'both' || modalMobileTab === 'photo') && (
              <div className={styles.editReceiptImagePanel}>
                {editingReceipt.imageUrl ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={editingReceipt.imageUrl}
                      alt={editingReceipt.payee}
                      className={styles.editReceiptImage}
                      onClick={() => {
                        setFullscreenPhotoUrl(editingReceipt.imageUrl);
                        setIsLightboxZoomed(false);
                      }}
                      style={{ cursor: 'zoom-in' }}
                      title="Tap to zoom full screen"
                      onError={(e) => {
                        const target = e.currentTarget;
                        if (target.src.includes('/uploads/') && !target.src.includes('/api/uploads/')) {
                          target.src = target.src.replace('/uploads/', '/api/uploads/');
                        }
                      }}
                    />
                    <div style={{ marginTop: '10px', display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
                      <button
                        type="button"
                        onClick={() => {
                          setFullscreenPhotoUrl(editingReceipt.imageUrl);
                          setIsLightboxZoomed(false);
                        }}
                        style={{
                          fontSize: '11px',
                          fontWeight: 700,
                          color: '#7A222B',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          background: '#FFFFFF',
                          padding: '6px 12px',
                          borderRadius: '8px',
                          border: '1px solid #E5DCD0',
                          cursor: 'pointer',
                        }}
                      >
                        <Maximize2 size={13} /> Tap to Zoom Full Screen
                      </button>
                      <a
                        href={editingReceipt.imageUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          fontSize: '11px',
                          fontWeight: 700,
                          color: '#5A514B',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          textDecoration: 'none',
                          background: '#FFFFFF',
                          padding: '6px 10px',
                          borderRadius: '8px',
                          border: '1px solid #E5DCD0',
                        }}
                      >
                        <ExternalLink size={12} /> Open File
                      </a>
                    </div>
                  </>
                ) : (
                  <div style={{ textAlign: 'center', color: '#8C8075', padding: '30px' }}>
                    <Receipt size={48} color="#B45309" />
                    <div style={{ fontSize: '13px', fontWeight: 700, marginTop: '8px' }}>No Image File</div>
                    <div style={{ fontSize: '11px' }}>Manually created or text import</div>
                  </div>
                )}
              </div>
            )}

            {/* Right: Editable Fields */}
            {(modalMobileTab === 'both' || modalMobileTab === 'form') && (
              <div className={styles.editReceiptFormGrid}>
                <div className={styles.modalTipBanner}>
                  <Lightbulb size={16} color="#D97706" style={{ flexShrink: 0 }} />
                  <span>Compare with the original photo. Changes automatically recalculate book equivalents and live reports.</span>
                </div>

                <div>
                  <label className={styles.inputLabel}>Payee / Vendor Name *</label>
                  <input
                    type="text"
                    className={styles.inputField}
                    value={editFormData.payee}
                    onChange={(e) => setEditFormData({ ...editFormData, payee: e.target.value })}
                    placeholder="e.g. Starbucks, Chip Mong Supermarket"
                    required
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '12px' }}>
                  <div>
                    <label className={styles.inputLabel}>Total Amount *</label>
                    <input
                      type="number"
                      step="any"
                      className={styles.inputField}
                      value={editFormData.total}
                      onChange={(e) => setEditFormData({ ...editFormData, total: e.target.value })}
                      required
                    />
                  </div>

                  <div>
                    <label className={styles.inputLabel}>Currency *</label>
                    <div className={styles.currencyToggleContainer}>
                      <button
                        type="button"
                        className={`${styles.currencyToggleBtn} ${editFormData.currency === 'KHR' ? styles.currencyToggleBtnActiveKhr : ''}`}
                        onClick={() => setEditFormData({ ...editFormData, currency: 'KHR' })}
                      >
                        ៛ KHR
                      </button>
                      <button
                        type="button"
                        className={`${styles.currencyToggleBtn} ${editFormData.currency === 'USD' ? styles.currencyToggleBtnActiveUsd : ''}`}
                        onClick={() => setEditFormData({ ...editFormData, currency: 'USD' })}
                      >
                        $ USD
                      </button>
                    </div>
                  </div>
                </div>

                {/* Live Dual Currency Conversion Card */}
                {(() => {
                  const numTotal = parseFloat(editFormData.total) || 0;
                  const rate = workspaceSettings.exchangeRate || 4100;
                  const isUsd = editFormData.currency === 'USD';
                  const convertedAmount = isUsd ? Math.round(numTotal * rate) : numTotal / rate;
                  const formattedConverted = isUsd
                    ? `${convertedAmount.toLocaleString()} ៛ KHR`
                    : `$${convertedAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`;

                  return (
                    <div className={styles.dualCurrencyCalcCard}>
                      <div className={styles.dualCurrencyHeaderRow}>
                        <span className={styles.dualCurrencyTitle}>
                          <TrendingUp size={13} color="#7A222B" /> Dual Currency Exchange (1 USD = {rate.toLocaleString()} ៛)
                        </span>
                        <span className={styles.dualCurrencyBaseBadge}>
                          Master Ledger: {workspaceSettings.baseCurrency}
                        </span>
                      </div>
                      <div className={styles.dualCurrencyValuesRow}>
                        <div className={styles.dualCurrencyCol}>
                          <span className={styles.dualCurrencyLabel}>Paid Amount</span>
                          <span className={styles.dualCurrencyPrimaryVal}>
                            {isUsd ? `$${numTotal.toFixed(2)} USD` : `${Math.round(numTotal).toLocaleString()} ៛ KHR`}
                          </span>
                        </div>
                        <span className={styles.dualCurrencyArrow}>
                          <ArrowRight size={14} />
                        </span>
                        <div className={styles.dualCurrencyCol} style={{ textAlign: 'right' }}>
                          <span className={styles.dualCurrencyLabel}>Book Equivalent ({isUsd ? 'KHR' : 'USD'})</span>
                          <span className={styles.dualCurrencyEquivVal}>
                            {formattedConverted}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label className={styles.inputLabel}>Date (DD/MM/YYYY)</label>
                    <input
                      type="text"
                      className={styles.inputField}
                      value={editFormData.date}
                      onChange={(e) => setEditFormData({ ...editFormData, date: e.target.value })}
                      placeholder="04/10/2026"
                    />
                  </div>

                  <div>
                    <label className={styles.inputLabel}>VAT Amount</label>
                    <input
                      type="number"
                      step="any"
                      className={styles.inputField}
                      value={editFormData.vat}
                      onChange={(e) => setEditFormData({ ...editFormData, vat: e.target.value })}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label className={styles.inputLabel}>Invoice / Receipt #</label>
                    <input
                      type="text"
                      className={styles.inputField}
                      value={editFormData.receiptNo}
                      onChange={(e) => setEditFormData({ ...editFormData, receiptNo: e.target.value })}
                      placeholder="e.g. INV-1094"
                    />
                  </div>

                  <div>
                    <label className={styles.inputLabel}>Vendor TIN / Tax ID</label>
                    <input
                      type="text"
                      className={styles.inputField}
                      value={editFormData.vendorTin}
                      onChange={(e) => setEditFormData({ ...editFormData, vendorTin: e.target.value })}
                      placeholder="e.g. K008-902..."
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label className={styles.inputLabel}>Expense Category</label>
                    <select
                      className={styles.selectField}
                      value={editFormData.expenseCode}
                      onChange={(e) => setEditFormData({ ...editFormData, expenseCode: e.target.value })}
                    >
                      {workspaceSettings.expenseCodes.map((cat) => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                      {editFormData.expenseCode && !workspaceSettings.expenseCodes.includes(editFormData.expenseCode) && (
                        <option value={editFormData.expenseCode}>{editFormData.expenseCode}</option>
                      )}
                    </select>
                  </div>

                  <div>
                    <label className={styles.inputLabel}>Department</label>
                    <select
                      className={styles.selectField}
                      value={editFormData.department}
                      onChange={(e) => setEditFormData({ ...editFormData, department: e.target.value })}
                    >
                      {workspaceSettings.departments.map((dept) => (
                        <option key={dept} value={dept}>{dept}</option>
                      ))}
                      {editFormData.department && !workspaceSettings.departments.includes(editFormData.department) && (
                        <option value={editFormData.department}>{editFormData.department}</option>
                      )}
                    </select>
                  </div>
                </div>

                <div>
                  <label className={styles.inputLabel}>Notes / Purpose</label>
                  <input
                    type="text"
                    className={styles.inputField}
                    value={editFormData.description}
                    onChange={(e) => setEditFormData({ ...editFormData, description: e.target.value })}
                    placeholder="e.g. Client lunch meeting"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Footer Controls */}
          <div className={styles.editReceiptModalFooter}>
            <button
              type="button"
              className={styles.btnDeleteReceipt}
              onClick={() => handleDeleteReceipt(editingReceipt.id)}
              disabled={isDeletingReceipt || isSavingEdit}
            >
              <Trash2 size={14} />
              {isDeletingReceipt ? 'Deleting...' : 'Delete Receipt'}
            </button>

            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                type="button"
                className={styles.btnSecondarySm}
                onClick={handleCloseEditModal}
                disabled={isSavingEdit}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={styles.btnApproveReport}
                style={{ width: 'auto', padding: '10px 22px', fontSize: '13px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                disabled={isSavingEdit || isDeletingReceipt}
              >
                {isSavingEdit ? (
                  <>
                    <Loader2 size={15} className={styles.spinning} /> Saving Changes...
                  </>
                ) : (
                  <>
                    <Save size={15} /> Save Corrections
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export default EditReceiptModal;

