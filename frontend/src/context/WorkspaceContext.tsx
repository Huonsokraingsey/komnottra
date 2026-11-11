'use client';

import React, { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import {
  CurrentUser,
  WorkspaceSettings,
  ReceiptData,
  StagedReceipt,
  EditFormData,
  PendingInvite,
  TRANSLATIONS,
} from '@/types';
import { toIsoDate } from '@/lib/dateUtils';

interface WorkspaceContextType {
  // Auth
  currentUser: CurrentUser | null;
  setCurrentUser: React.Dispatch<React.SetStateAction<CurrentUser | null>>;
  isAuthLoading: boolean;
  fetchSession: () => Promise<void>;
  handleLogout: () => Promise<void>;
  getUserInitials: (user?: CurrentUser | null) => string;

  // Workspace
  workspaceSettings: WorkspaceSettings;
  setWorkspaceSettings: React.Dispatch<React.SetStateAction<WorkspaceSettings>>;
  isSavingSettings: boolean;
  fetchWorkspace: () => Promise<void>;
  settingsNotice: string;
  setSettingsNotice: (notice: string) => void;

  // Team
  members: any[];
  pendingInvites: PendingInvite[];
  fetchMembers: () => Promise<void>;
  isRefreshingMembers: boolean;
  handleRemoveMember: (memberId: string) => Promise<void>;

  // Receipts
  receipts: ReceiptData[];
  setReceipts: React.Dispatch<React.SetStateAction<ReceiptData[]>>;
  fetchLiveReceipts: () => Promise<void>;

  // Approval Queue
  approvalQueue: any[];
  selectedAuditItem: any | null;
  setSelectedAuditItem: (item: any | null) => void;
  selectedApprovalIds: string[];
  setSelectedApprovalIds: React.Dispatch<React.SetStateAction<string[]>>;
  handleToggleSelectApproval: (id: string) => void;
  handleToggleSelectAllApprovals: () => void;
  handleQueueDecision: (id: string, action: 'approve' | 'reject') => Promise<void>;
  handleApproveAllQueue: () => Promise<void>;
  handleApproveSelectedQueue: () => Promise<void>;
  handleRejectSelectedQueue: () => Promise<void>;
  isBatchApproving: boolean;

  // Staged File Uploads & Camera
  stagedReceipts: StagedReceipt[];
  setStagedReceipts: React.Dispatch<React.SetStateAction<StagedReceipt[]>>;
  handleAddFilesToStage: (files: FileList | File[]) => Promise<void>;
  handleRemoveStaged: (id: string) => void;
  handleClearStaged: () => void;

  // Webcam
  isWebcamModalOpen: boolean;
  setIsWebcamModalOpen: (open: boolean) => void;
  handleOpenWebcamModal: () => void;
  handleCloseWebcamModal: () => void;
  webcamStream: MediaStream | null;
  webcamVideoRef: React.RefObject<HTMLVideoElement | null>;
  lastSnappedNotice: string;
  webcamError: string;
  handleSnapWebcamFrame: () => void;
  handleTriggerCamera: () => void;
  mobileCameraInputRef: React.RefObject<HTMLInputElement | null>;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  isMobileDevice: boolean;

  // Edit / Inspect Modal
  editingReceipt: ReceiptData | null;
  setEditingReceipt: (receipt: ReceiptData | null) => void;
  editFormData: EditFormData;
  setEditFormData: React.Dispatch<React.SetStateAction<EditFormData>>;
  isSavingEdit: boolean;
  isDeletingReceipt: boolean;
  modalMobileTab: 'both' | 'photo' | 'form';
  setModalMobileTab: (tab: 'both' | 'photo' | 'form') => void;
  handleOpenEditReceipt: (receipt: ReceiptData) => void;
  handleCloseEditModal: () => void;
  handleSaveEditReceipt: (e?: React.FormEvent) => Promise<void>;
  handleSaveAndApproveReceipt: () => Promise<void>;
  handleDeleteReceipt: (id: string) => Promise<void>;

  // Lightbox
  fullscreenPhotoUrl: string | null;
  setFullscreenPhotoUrl: (url: string | null) => void;
  isLightboxZoomed: boolean;
  setIsLightboxZoomed: (zoomed: boolean | ((prev: boolean) => boolean)) => void;

  // Sidebar & Layout
  isMobileSidebarOpen: boolean;
  setIsMobileSidebarOpen: (open: boolean) => void;

  // Computed Financials
  exchangeRate: number;
  isBaseUsd: boolean;
  totalSpendKhr: number;
  totalSpendUsd: number;
  t: typeof TRANSLATIONS.en;
}

const WorkspaceContext = createContext<WorkspaceContextType | undefined>(undefined);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const t = TRANSLATIONS.en;

  // User Authentication & Session State
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);

  // Workspace Settings
  const [workspaceSettings, setWorkspaceSettings] = useState<WorkspaceSettings>({
    name: 'Workspace',
    baseCurrency: 'KHR',
    exchangeRate: 4000,
    rateMode: 'NBC_AUTO',
    flagMissingTin: true,
    columns: [],
    expenseCodes: ['Meals', 'Transport', 'Office supplies', 'Utilities', 'Other'],
    departments: ['Administration', 'Sales', 'Engineering', 'Operations'],
  });
  const [isSavingSettings, setIsSavingSettings] = useState<boolean>(false);
  const [settingsNotice, setSettingsNoticeState] = useState<string>('');

  const setSettingsNotice = (notice: string) => {
    setSettingsNoticeState(notice);
    if (notice) {
      setTimeout(() => setSettingsNoticeState(''), 5000);
    }
  };

  // Team & Members
  const [members, setMembers] = useState<any[]>([]);
  const [pendingInvites, setPendingInvites] = useState<PendingInvite[]>([]);
  const [isRefreshingMembers, setIsRefreshingMembers] = useState<boolean>(false);

  // Live Database Receipts
  const [receipts, setReceipts] = useState<ReceiptData[]>([]);

  // Approvals & Duplicate Queue State
  const [approvalQueue, setApprovalQueue] = useState<any[]>([]);
  const [selectedAuditItem, setSelectedAuditItem] = useState<any | null>(null);
  const [selectedApprovalIds, setSelectedApprovalIds] = useState<string[]>([]);
  const [isBatchApproving, setIsBatchApproving] = useState<boolean>(false);

  // Staged Queue for Native Camera & Batch Scanning
  const [stagedReceipts, setStagedReceipts] = useState<StagedReceipt[]>([]);

  // Camera & Mobile Refs
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mobileCameraInputRef = useRef<HTMLInputElement | null>(null);
  const webcamVideoRef = useRef<HTMLVideoElement | null>(null);
  const [isWebcamModalOpen, setIsWebcamModalOpen] = useState<boolean>(false);
  const [webcamStream, setWebcamStream] = useState<MediaStream | null>(null);
  const [lastSnappedNotice, setLastSnappedNotice] = useState<string>('');
  const [webcamError, setWebcamError] = useState<string>('');
  const [isMobileDevice, setIsMobileDevice] = useState<boolean>(false);

  // Batch Review Screen & Edit Inspector Modal State
  const [editingReceipt, setEditingReceipt] = useState<ReceiptData | null>(null);
  const [editFormData, setEditFormData] = useState<EditFormData>({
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
  });
  const [isSavingEdit, setIsSavingEdit] = useState<boolean>(false);
  const [isDeletingReceipt, setIsDeletingReceipt] = useState<boolean>(false);
  const [modalMobileTab, setModalMobileTab] = useState<'both' | 'photo' | 'form'>('both');
  const [fullscreenPhotoUrl, setFullscreenPhotoUrl] = useState<string | null>(null);
  const [isLightboxZoomed, setIsLightboxZoomed] = useState<boolean>(false);

  // Mobile Drawer State
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState<boolean>(false);

  // Device check
  useEffect(() => {
    if (typeof navigator !== 'undefined') {
      setIsMobileDevice(/Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
    }
  }, []);

  const getUserInitials = (user?: CurrentUser | null) => {
    if (user?.name) {
      const parts = user.name.trim().split(/\s+/);
      if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
      return parts[0].slice(0, 2).toUpperCase();
    }
    if (user?.email) {
      return user.email.slice(0, 2).toUpperCase();
    }
    return 'U';
  };

  const fetchSession = async () => {
    try {
      const res = await fetch('/api/auth/me');
      const data = await res.json();
      if (data.authenticated && data.user) {
        setCurrentUser(data.user);
        if (data.user.workspaceId) {
          await fetchWorkspace();
          await fetchLiveReceipts();
          await fetchMembers();
        }
      } else {
        setCurrentUser(null);
      }
    } catch (err) {
      console.error('Session check error:', err);
    } finally {
      setIsAuthLoading(false);
    }
  };

  const fetchWorkspace = async () => {
    try {
      const res = await fetch('/api/workspace');
      const data = await res.json();
      if (data.success && data.workspace) {
        const loadedRate = data.workspace.exchangeRate || 4000;
        const rawCodes = Array.isArray(data.workspace.expenseCodes) ? data.workspace.expenseCodes : [];
        const rawDepts = Array.isArray(data.workspace.departments) ? data.workspace.departments : [];
        const loadedCodes = rawCodes.length > 0 ? rawCodes : ['Meals', 'Transport', 'Office supplies', 'Utilities', 'Other'];
        const loadedDepts = rawDepts.length > 0 ? rawDepts : ['Administration', 'Sales', 'Engineering', 'Operations'];

        setWorkspaceSettings({
          id: data.workspace.id,
          name: data.workspace.name,
          baseCurrency: data.workspace.baseCurrency || 'KHR',
          exchangeRate: loadedRate,
          rateMode: data.workspace.rateMode || 'NBC_AUTO',
          flagMissingTin: data.workspace.flagMissingTin ?? true,
          companyTin: data.workspace.companyTin || '',
          companyAddress: data.workspace.companyAddress || '',
          nameKm: data.workspace.nameKm || '',
          columns: data.workspace.columns || [],
          expenseCodes: loadedCodes,
          departments: loadedDepts,
        });
      }
    } catch (err) {
      console.error('Failed to load workspace settings:', err);
    }
  };

  const fetchLiveReceipts = async () => {
    try {
      const res = await fetch('/api/receipts');
      const data = await res.json();
      if (data.success && data.receipts) {
        setReceipts(data.receipts);
        const pending = data.receipts
          .filter((r: ReceiptData) => r.status === 'PENDING')
          .map((r: ReceiptData) => ({
            id: r.id,
            vendor: r.payee,
            claimant: r.claimant?.name || r.claimant?.email || 'Staff member',
            date: r.date,
            category: r.expenseCode || 'General',
            total: r.total,
            currency: r.currency,
            vat: r.vat,
            flag: r.vendorTin === '—' ? 'Missing TIN' : 'Needs review',
            note: r.description || 'Submitted expense claim',
            imageUrl: r.imageUrl,
          }));
        setApprovalQueue(pending);
      }
    } catch (err) {
      console.error('Failed to load receipts:', err);
    }
  };

  const fetchMembers = async () => {
    setIsRefreshingMembers(true);
    try {
      const res = await fetch('/api/workspace/members');
      const data = await res.json();
      if (data.success) {
        setMembers(data.members || []);
        setPendingInvites(data.invites || []);
      }
    } catch (err) {
      console.error('Failed to fetch members:', err);
    } finally {
      setIsRefreshingMembers(false);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    if (!confirm('Are you sure you want to remove this user from the workspace?')) return;
    try {
      const res = await fetch('/api/workspace/members', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId }),
      });
      const data = await res.json();
      if (data.success) {
        fetchMembers();
      } else {
        alert(data.error || 'Failed to remove member');
      }
    } catch (err: any) {
      alert('Error: ' + err.message);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setCurrentUser(null);
    router.push('/login');
  };

  // Image compression
  const compressReceiptFile = (file: File): Promise<{ file: File; previewUrl: string; size: number }> => {
    return new Promise((resolve) => {
      if (file.type === 'application/pdf') {
        resolve({ file, previewUrl: '', size: file.size });
        return;
      }

      const img = new Image();
      const objectUrl = URL.createObjectURL(file);

      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        const MAX_DIMENSION = 1600;
        let width = img.width;
        let height = img.height;

        if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
          if (width > height) {
            height = Math.round((height * MAX_DIMENSION) / width);
            width = MAX_DIMENSION;
          } else {
            width = Math.round((width * MAX_DIMENSION) / height);
            height = MAX_DIMENSION;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');

        if (!ctx) {
          resolve({ file, previewUrl: '', size: file.size });
          return;
        }

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve({ file, previewUrl: dataUrl, size: file.size });
              return;
            }
            const cleanName = file.name.replace(/\.[^/.]+$/, '') + '.jpg';
            const compressedFile = new File([blob], cleanName, {
              type: 'image/jpeg',
              lastModified: Date.now(),
            });
            resolve({
              file: compressedFile,
              previewUrl: dataUrl,
              size: blob.size,
            });
          },
          'image/jpeg',
          0.82
        );
      };

      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        resolve({ file, previewUrl: '', size: file.size });
      };

      img.src = objectUrl;
    });
  };

  const handleAddFilesToStage = async (files: FileList | File[]) => {
    const list = Array.from(files);
    const results = await Promise.all(
      list.map(async (file) => {
        const isImg = file.type.startsWith('image/');
        const isPdf = file.type === 'application/pdf';
        if (!isImg && !isPdf) return null;

        const { file: optimizedFile, previewUrl, size } = await compressReceiptFile(file);
        return {
          id: `staged-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          file: optimizedFile,
          previewUrl,
          name: file.name,
          size,
        };
      })
    );

    const valid = results.filter((item): item is StagedReceipt => item !== null);
    if (valid.length > 0) {
      setStagedReceipts((prev) => [...prev, ...valid]);
    }
  };

  const handleRemoveStaged = (id: string) => {
    setStagedReceipts((prev) => prev.filter((p) => p.id !== id));
  };

  const handleClearStaged = () => {
    setStagedReceipts([]);
  };

  // Camera stream
  const startWebcamStream = async () => {
    setWebcamError('');
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setWebcamError('Webcam not supported or blocked in this browser.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1920, min: 1280 },
          height: { ideal: 1080, min: 720 },
        },
      });
      setWebcamStream(stream);
      if (webcamVideoRef.current) {
        webcamVideoRef.current.srcObject = stream;
        webcamVideoRef.current.play();
      }
    } catch (err: any) {
      console.error('Webcam start error:', err);
      setWebcamError(err.message || 'Camera access denied or webcam in use by another app.');
    }
  };

  const stopWebcamStream = () => {
    if (webcamStream) {
      webcamStream.getTracks().forEach((track) => track.stop());
      setWebcamStream(null);
    }
    if (webcamVideoRef.current) {
      webcamVideoRef.current.srcObject = null;
    }
  };

  const handleOpenWebcamModal = () => {
    setIsWebcamModalOpen(true);
    startWebcamStream();
  };

  const handleCloseWebcamModal = () => {
    stopWebcamStream();
    setIsWebcamModalOpen(false);
  };

  const handleSnapWebcamFrame = () => {
    if (!webcamVideoRef.current) return;
    const video = webcamVideoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], `receipt-snap-${Date.now()}.jpg`, { type: 'image/jpeg' });
      setStagedReceipts((prev) => [
        ...prev,
        {
          id: `staged-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          file,
          previewUrl: dataUrl,
          name: `Receipt #${prev.length + 1} (Camera)`,
          size: blob.size,
        },
      ]);
      setLastSnappedNotice(`Receipt added to tray!`);
      setTimeout(() => setLastSnappedNotice(''), 2000);
    }, 'image/jpeg', 0.82);
  };

  const handleTriggerCamera = () => {
    if (isMobileDevice) {
      mobileCameraInputRef.current?.click();
    } else {
      handleOpenWebcamModal();
    }
  };

  // Inspect & Edit Receipt Modal
  const handleOpenEditReceipt = (receipt: ReceiptData) => {
    setEditingReceipt(receipt);
    setModalMobileTab('both');
    const isIncome = receipt.type === 'INCOME';
    const initialItems = receipt.items && receipt.items.length > 0 ? [...receipt.items] : [];
    setEditFormData({
      payee: receipt.payee || '',
      receiptNo: receipt.receiptNo && receipt.receiptNo !== '—' ? receipt.receiptNo : '',
      date: toIsoDate(receipt.date) || new Date().toISOString().split('T')[0],
      total: String(Math.abs(receipt.total ?? 0)),
      currency: (receipt.currency === 'USD' ? 'USD' : 'KHR'),
      vat: String(receipt.vat ?? 0),
      vendorTin: receipt.vendorTin && receipt.vendorTin !== '—' ? receipt.vendorTin : '',
      expenseCode: receipt.expenseCode || (workspaceSettings.expenseCodes[0] || 'General'),
      department: receipt.department || currentUser?.department || (workspaceSettings.departments[0] || 'General'),
      description: receipt.description || '',
      type: isIncome ? 'INCOME' : 'EXPENSE',
      items: initialItems,
      qty: receipt.qty || (initialItems.length > 0 ? initialItems.reduce((acc, it) => acc + (it.qty || 1), 0) : 1),
    });
  };

  const handleCloseEditModal = () => {
    setEditingReceipt(null);
  };

  const handleSaveAndApproveReceipt = async () => {
    if (!editingReceipt) return;
    if (currentUser?.role !== 'OWNER') {
      alert('Only Workspace Owners have authority to approve expense claims into reports.');
      return;
    }
    setIsSavingEdit(true);
    try {
      const parsedTotal = parseFloat(String(editFormData.total)) || 0;
      const parsedVat = parseFloat(String(editFormData.vat)) || 0;

      const res = await fetch('/api/receipts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingReceipt.id,
          payee: editFormData.payee.trim() || 'Unknown Vendor',
          receiptNo: editFormData.receiptNo.trim() || '—',
          date: toIsoDate(editFormData.date) || editFormData.date || new Date().toISOString().split('T')[0],
          total: parsedTotal,
          currency: editFormData.currency,
          vat: parsedVat,
          vendorTin: editFormData.vendorTin.trim() || '—',
          expenseCode: editFormData.expenseCode,
          department: editFormData.department,
          description: editFormData.description,
          items: editFormData.items,
          qty: editFormData.qty,
          type: editFormData.type === 'INCOME' ? 'INCOME' : 'EXPENSE',
          status: 'APPROVED',
        }),
      });
      const data = await res.json();
      if (data.success) {
        await fetchLiveReceipts();
        setEditingReceipt(null);
        setSelectedAuditItem(null);
        setSelectedApprovalIds((prev) => prev.filter((i) => i !== editingReceipt.id));
        setSettingsNotice('Receipt approved and committed to the official tax ledger!');
      } else {
        alert(data.error || 'Failed to approve receipt');
      }
    } catch (err: any) {
      console.error('Error approving receipt:', err);
      alert('Failed to approve receipt: ' + err.message);
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleSaveEditReceipt = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!editingReceipt) return;

    setIsSavingEdit(true);
    try {
      const res = await fetch('/api/receipts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingReceipt.id,
          payee: editFormData.payee,
          receiptNo: editFormData.receiptNo,
          date: toIsoDate(editFormData.date) || editFormData.date,
          total: parseFloat(String(editFormData.total)) || 0,
          currency: editFormData.currency,
          vat: parseFloat(String(editFormData.vat)) || 0,
          vendorTin: editFormData.vendorTin,
          expenseCode: editFormData.expenseCode,
          department: editFormData.department,
          description: editFormData.description,
          items: editFormData.items,
          qty: editFormData.qty,
        }),
      });
      const data = await res.json();
      if (data.success && data.receipt) {
        await fetchLiveReceipts();
        setEditingReceipt(null);
        setSettingsNotice('Receipt details successfully updated!');
      } else {
        alert(data.error || 'Failed to update receipt');
      }
    } catch (err) {
      console.error('Error updating receipt:', err);
      alert('Failed to save receipt updates');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteReceipt = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this receipt? This action cannot be undone.')) {
      return;
    }

    setIsDeletingReceipt(true);
    try {
      const res = await fetch(`/api/receipts?id=${id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (data.success) {
        await fetchLiveReceipts();
        setEditingReceipt(null);
        setSettingsNotice('Receipt deleted successfully.');
      } else {
        alert(data.error || 'Failed to delete receipt');
      }
    } catch (err) {
      console.error('Error deleting receipt:', err);
      alert('Failed to delete receipt');
    } finally {
      setIsDeletingReceipt(false);
    }
  };

  // Approvals decisions
  const handleQueueDecision = async (id: string, action: 'approve' | 'reject') => {
    if (action === 'approve' && currentUser?.role !== 'OWNER') {
      alert('Only the Workspace Owner has the authority to approve expense claims into reports.');
      return;
    }
    try {
      const res = await fetch('/api/receipts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          status: action === 'approve' ? 'APPROVED' : 'REJECTED',
        }),
      });
      const data = await res.json();
      if (data.success) {
        await fetchLiveReceipts();
        setSelectedAuditItem(null);
        setSelectedApprovalIds((prev) => prev.filter((i) => i !== id));
        setSettingsNotice(action === 'approve' ? 'Receipt approved and added to reports!' : 'Receipt claim rejected.');
      } else {
        alert(data.error || 'Failed to update receipt status');
      }
    } catch (err) {
      console.error('Approval decision error:', err);
    }
  };

  const handleToggleSelectApproval = (id: string) => {
    setSelectedApprovalIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAllApprovals = () => {
    if (selectedApprovalIds.length === approvalQueue.length && approvalQueue.length > 0) {
      setSelectedApprovalIds([]);
    } else {
      setSelectedApprovalIds(approvalQueue.map((item) => item.id));
    }
  };

  const handleApproveAllQueue = async () => {
    if (approvalQueue.length === 0) return;
    if (currentUser?.role !== 'OWNER') {
      alert('Only the Workspace Owner has the authority to approve all expense claims.');
      return;
    }
    const count = approvalQueue.length;
    if (!window.confirm(`As Workspace Owner, do you want to approve all ${count} pending claim${count > 1 ? 's' : ''}? They will immediately be added to the monthly expense reports.`)) {
      return;
    }
    setIsBatchApproving(true);
    try {
      const allIds = approvalQueue.map((item) => item.id);
      const res = await fetch('/api/receipts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ids: allIds,
          status: 'APPROVED',
        }),
      });
      const data = await res.json();
      if (data.success) {
        await fetchLiveReceipts();
        setSelectedAuditItem(null);
        setSelectedApprovalIds([]);
        setSettingsNotice(`Successfully approved all ${count} claim${count > 1 ? 's' : ''}! They are now recorded in Reports.`);
      } else {
        alert(data.error || 'Failed to approve all claims');
      }
    } catch (err: any) {
      console.error('Batch approval error:', err);
      alert('Error approving all claims: ' + err.message);
    } finally {
      setIsBatchApproving(false);
    }
  };

  const handleApproveSelectedQueue = async () => {
    if (selectedApprovalIds.length === 0) return;
    if (currentUser?.role !== 'OWNER') {
      alert('Only the Workspace Owner has the authority to approve expense claims.');
      return;
    }
    const count = selectedApprovalIds.length;
    if (!window.confirm(`Approve ${count} selected claim${count > 1 ? 's' : ''}?`)) {
      return;
    }
    setIsBatchApproving(true);
    try {
      const res = await fetch('/api/receipts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ids: selectedApprovalIds,
          status: 'APPROVED',
        }),
      });
      const data = await res.json();
      if (data.success) {
        await fetchLiveReceipts();
        setSelectedAuditItem(null);
        setSelectedApprovalIds([]);
        setSettingsNotice(`Successfully approved ${count} selected claim${count > 1 ? 's' : ''}!`);
      } else {
        alert(data.error || 'Failed to approve selected claims');
      }
    } catch (err: any) {
      console.error('Batch approval error:', err);
      alert('Error approving selected claims: ' + err.message);
    } finally {
      setIsBatchApproving(false);
    }
  };

  const handleRejectSelectedQueue = async () => {
    if (selectedApprovalIds.length === 0) return;
    const count = selectedApprovalIds.length;
    if (!window.confirm(`Reject ${count} selected claim${count > 1 ? 's' : ''}?`)) {
      return;
    }
    setIsBatchApproving(true);
    try {
      const res = await fetch('/api/receipts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ids: selectedApprovalIds,
          status: 'REJECTED',
        }),
      });
      const data = await res.json();
      if (data.success) {
        await fetchLiveReceipts();
        setSelectedAuditItem(null);
        setSelectedApprovalIds([]);
        setSettingsNotice(`Rejected ${count} claim${count > 1 ? 's' : ''}.`);
      } else {
        alert(data.error || 'Failed to reject selected claims');
      }
    } catch (err: any) {
      console.error('Batch rejection error:', err);
      alert('Error rejecting claims: ' + err.message);
    } finally {
      setIsBatchApproving(false);
    }
  };

  // Initial load
  useEffect(() => {
    fetchSession();
  }, []);

  // Computed Financials
  const isBaseUsd = workspaceSettings.baseCurrency === 'USD';
  const exchangeRate = (workspaceSettings.exchangeRate && workspaceSettings.exchangeRate >= 1) ? workspaceSettings.exchangeRate : 4000;

  // Spend totals count approved expenses only (income is tracked separately).
  const approvedReceipts = receipts.filter(
    (r) => (r.status === 'APPROVED' || r.status === 'REIMBURSED') && r.type !== 'INCOME'
  );

  const totalSpendKhr = approvedReceipts.reduce((acc, r) => {
    if (r.currency === 'USD') return acc + Math.round(r.total * exchangeRate);
    return acc + r.total;
  }, 0);

  const totalSpendUsd = approvedReceipts.reduce((acc, r) => {
    if (r.currency === 'USD') return acc + r.total;
    return acc + (r.total / exchangeRate);
  }, 0);

  return (
    <WorkspaceContext.Provider
      value={{
        currentUser,
        setCurrentUser,
        isAuthLoading,
        fetchSession,
        handleLogout,
        getUserInitials,

        workspaceSettings,
        setWorkspaceSettings,
        isSavingSettings,
        fetchWorkspace,
        settingsNotice,
        setSettingsNotice,

        members,
        pendingInvites,
        fetchMembers,
        isRefreshingMembers,
        handleRemoveMember,

        receipts,
        setReceipts,
        fetchLiveReceipts,

        approvalQueue,
        selectedAuditItem,
        setSelectedAuditItem,
        selectedApprovalIds,
        setSelectedApprovalIds,
        handleToggleSelectApproval,
        handleToggleSelectAllApprovals,
        handleQueueDecision,
        handleApproveAllQueue,
        handleApproveSelectedQueue,
        handleRejectSelectedQueue,
        isBatchApproving,

        stagedReceipts,
        setStagedReceipts,
        handleAddFilesToStage,
        handleRemoveStaged,
        handleClearStaged,

        isWebcamModalOpen,
        setIsWebcamModalOpen,
        handleOpenWebcamModal,
        handleCloseWebcamModal,
        webcamStream,
        webcamVideoRef,
        lastSnappedNotice,
        webcamError,
        handleSnapWebcamFrame,
        handleTriggerCamera,
        mobileCameraInputRef,
        fileInputRef,
        isMobileDevice,

        editingReceipt,
        setEditingReceipt,
        editFormData,
        setEditFormData,
        isSavingEdit,
        isDeletingReceipt,
        modalMobileTab,
        setModalMobileTab,
        handleOpenEditReceipt,
        handleCloseEditModal,
        handleSaveEditReceipt,
        handleSaveAndApproveReceipt,
        handleDeleteReceipt,

        fullscreenPhotoUrl,
        setFullscreenPhotoUrl,
        isLightboxZoomed,
        setIsLightboxZoomed,

        isMobileSidebarOpen,
        setIsMobileSidebarOpen,

        exchangeRate,
        isBaseUsd,
        totalSpendKhr,
        totalSpendUsd,
        t,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) {
    throw new Error('useWorkspace must be used within a WorkspaceProvider');
  }
  return context;
}

