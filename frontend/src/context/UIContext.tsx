'use client';

import React, { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { toIsoDate } from '@/lib/dateUtils';
import { useCurrentUser } from '@/hooks/useSession';
import { useWorkspaceInfo } from '@/hooks/useWorkspaceSettings';
import type { EditFormData, ReceiptData } from '@/types';

/**
 * Screen state shared by the layout and pop-ups (not server data):
 * the green notice, the full-screen photo viewer and the receipt edit pop-up.
 */
interface UIContextType {
  // Notice shown at the top of the app for a few seconds (green, or red for errors)
  settingsNotice: string;
  settingsNoticeTone: 'success' | 'error';
  setSettingsNotice: (notice: string, tone?: 'success' | 'error') => void;

  // Full-screen photo viewer
  fullscreenPhotoUrl: string | null;
  setFullscreenPhotoUrl: (url: string | null) => void;
  isLightboxZoomed: boolean;
  setIsLightboxZoomed: (zoomed: boolean | ((prev: boolean) => boolean)) => void;

  // Receipt edit pop-up (opened from Home, Approvals, Export and Archive)
  editingReceipt: ReceiptData | null;
  editFormData: EditFormData;
  setEditFormData: React.Dispatch<React.SetStateAction<EditFormData>>;
  handleOpenEditReceipt: (receipt: ReceiptData) => void;
  handleCloseEditModal: () => void;
}

const EMPTY_FORM: EditFormData = {
  payee: '',
  receiptNo: '',
  date: '',
  total: '',
  currency: 'KHR',
  vat: '',
  vendorTin: '',
  expenseCode: 'General',
  department: 'General',
  description: '',
};

const UIContext = createContext<UIContextType | undefined>(undefined);

export function UIProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useCurrentUser();
  const { workspaceSettings } = useWorkspaceInfo();

  const [settingsNotice, setNotice] = useState<string>('');
  const [settingsNoticeTone, setNoticeTone] = useState<'success' | 'error'>('success');
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setSettingsNotice = (notice: string, tone: 'success' | 'error' = 'success') => {
    setNotice(notice);
    setNoticeTone(tone);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    if (notice) noticeTimer.current = setTimeout(() => setNotice(''), 5000);
  };

  const [fullscreenPhotoUrl, setFullscreenPhotoUrl] = useState<string | null>(null);
  const [isLightboxZoomed, setIsLightboxZoomed] = useState<boolean>(false);

  const [editingReceipt, setEditingReceipt] = useState<ReceiptData | null>(null);
  const [editFormData, setEditFormData] = useState<EditFormData>(EMPTY_FORM);

  const handleOpenEditReceipt = (receipt: ReceiptData) => {
    const items = receipt.items && receipt.items.length > 0 ? [...receipt.items] : [];
    setEditingReceipt(receipt);
    setEditFormData({
      payee: receipt.payee || '',
      receiptNo: receipt.receiptNo && receipt.receiptNo !== '—' ? receipt.receiptNo : '',
      date: toIsoDate(receipt.date) || new Date().toISOString().split('T')[0],
      total: String(Math.abs(receipt.total ?? 0)),
      currency: receipt.currency === 'USD' ? 'USD' : 'KHR',
      vat: String(receipt.vat ?? 0),
      vendorTin: receipt.vendorTin && receipt.vendorTin !== '—' ? receipt.vendorTin : '',
      expenseCode: receipt.expenseCode || workspaceSettings.expenseCodes[0] || 'General',
      department: receipt.department || currentUser?.department || workspaceSettings.departments[0] || 'General',
      description: receipt.description || '',
      type: receipt.type === 'INCOME' ? 'INCOME' : 'EXPENSE',
      items,
      qty: receipt.qty || (items.length > 0 ? items.reduce((acc, it) => acc + (it.qty || 1), 0) : 1),
    });
  };

  const handleCloseEditModal = () => setEditingReceipt(null);

  return (
    <UIContext.Provider
      value={{
        settingsNotice,
        settingsNoticeTone,
        setSettingsNotice,
        fullscreenPhotoUrl,
        setFullscreenPhotoUrl,
        isLightboxZoomed,
        setIsLightboxZoomed,
        editingReceipt,
        editFormData,
        setEditFormData,
        handleOpenEditReceipt,
        handleCloseEditModal,
      }}
    >
      {children}
    </UIContext.Provider>
  );
}

export function useUI() {
  const context = useContext(UIContext);
  if (!context) throw new Error('useUI must be used inside UIProvider');
  return context;
}
