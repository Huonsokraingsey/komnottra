'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { ReceiptData } from '@/types';

export const INITIAL_DEMO_RECEIPTS: ReceiptData[] = [
  {
    id: 'demo-receipt-1',
    no: 1,
    date: new Date(Date.now() - 3600000 * 4).toISOString().split('T')[0],
    receiptNo: 'MC-2026-0891',
    payee: 'Moody Cafe (មូឌី កាហ្វេ)',
    vendorTin: 'K008-902104561',
    description: '2x Iced Americano, 1x Almond Croissant (Client Meeting)',
    department: 'Sales',
    project: 'SME Acquisition',
    expenseCode: 'Meals',
    paymentMethod: 'KHQR (Bakong)',
    currency: 'KHR',
    rate: 4100,
    amountExclVat: 21091,
    vat: 2109,
    total: 23200,
    totalBaseEquiv: 23200,
    status: 'PENDING',
    claimant: { name: 'Dara Sok', email: 'dara@komnottra.org' },
    imageUrl: '/uploads/sample_moody_cafe.jpg',
    rawExtractedJson: JSON.stringify({
      merchant_name: 'Moody Cafe',
      tax_id: 'K008-902104561',
      total_amount: 23200,
      currency: 'KHR',
      confidence: 0.98,
      items: [
        { name: 'Iced Americano', qty: 2, price: 16000 },
        { name: 'Almond Croissant', qty: 1, price: 7200 },
      ],
    }),
  },
  {
    id: 'demo-receipt-2',
    no: 2,
    date: new Date(Date.now() - 86400000).toISOString().split('T')[0],
    receiptNo: 'TE-48192',
    payee: 'TotalEnergies Toul Kork',
    vendorTin: 'K002-108293812',
    description: 'Fuel for field visit (Super 95 Premium)',
    department: 'Operations',
    project: 'Logistics',
    expenseCode: 'Transport',
    paymentMethod: 'Cash (KHR)',
    currency: 'KHR',
    rate: 4100,
    amountExclVat: 109091,
    vat: 10909,
    total: 120000,
    totalBaseEquiv: 120000,
    status: 'APPROVED',
    claimant: { name: 'Kim Chann', email: 'kim@komnottra.org' },
    approvedBy: { name: 'Demo Executive', email: 'demo@komnottra.org' },
    imageUrl: '/uploads/sample_phsar_thmey.svg',
  },
  {
    id: 'demo-receipt-3',
    no: 3,
    date: new Date(Date.now() - 86400000 * 2).toISOString().split('T')[0],
    receiptNo: 'LKY-99214',
    payee: 'Lucky Supermarket Sihanouk',
    vendorTin: 'K001-884920194',
    description: 'Office tea, coffee beans, and printer paper',
    department: 'Administration',
    project: 'Office HQ',
    expenseCode: 'Office supplies',
    paymentMethod: 'Visa / ABA',
    currency: 'USD',
    rate: 4100,
    amountExclVat: 13.18,
    vat: 1.32,
    total: 14.50,
    totalBaseEquiv: 59450,
    status: 'APPROVED',
    claimant: { name: 'Sophea Pich', email: 'sophea@komnottra.org' },
    approvedBy: { name: 'Demo Executive', email: 'demo@komnottra.org' },
    imageUrl: '/uploads/sample_lucky.svg',
  },
  {
    id: 'demo-receipt-4',
    no: 4,
    date: new Date(Date.now() - 86400000 * 4).toISOString().split('T')[0],
    receiptNo: 'SMT-004921',
    payee: 'Smart Axiata (Fibre Internet)',
    vendorTin: 'K003-918274621',
    description: 'Monthly office high-speed internet subscription',
    department: 'Engineering',
    project: 'Infrastructure',
    expenseCode: 'Utilities',
    paymentMethod: 'Bank Transfer (Bakong)',
    currency: 'USD',
    rate: 4100,
    amountExclVat: 59.09,
    vat: 5.91,
    total: 65.00,
    totalBaseEquiv: 266500,
    status: 'APPROVED',
    claimant: { name: 'Dara Sok', email: 'dara@komnottra.org' },
    approvedBy: { name: 'Demo Executive', email: 'demo@komnottra.org' },
    imageUrl: '/uploads/sample_edc.svg',
  },
];

export interface ExtractionSettings {
  extractMerchant: boolean;
  extractDate: boolean;
  extractTotal: boolean;
  extractTin: boolean;
  extractLineItems: boolean;
  extractVat: boolean;
  extractDepartment: boolean;
}

export const DEFAULT_EXTRACTION_SETTINGS: ExtractionSettings = {
  extractMerchant: true,
  extractDate: true,
  extractTotal: true,
  extractTin: true,
  extractLineItems: true,
  extractVat: true,
  extractDepartment: true,
};

export const DEFAULT_DEMO_CATEGORIES = [
  'Meals',
  'Transport',
  'Office supplies',
  'Utilities',
  'Client Entertainment',
  'Other',
];

export const DEFAULT_DEMO_DEPARTMENTS = [
  'Administration',
  'Sales',
  'Engineering',
  'Operations',
];

interface DemoContextType {
  receipts: ReceiptData[];
  baseCurrency: 'KHR' | 'USD';
  setBaseCurrency: (c: 'KHR' | 'USD') => void;
  exchangeRate: number;
  setExchangeRate: (r: number) => void;
  extractionSettings: ExtractionSettings;
  toggleExtractionField: (field: keyof ExtractionSettings) => void;
  categories: string[];
  addCategory: (cat: string) => void;
  removeCategory: (cat: string) => void;
  departments: string[];
  addDepartment: (dept: string) => void;
  removeDepartment: (dept: string) => void;
  addReceipt: (receipt: ReceiptData) => void;
  approveReceipt: (id: string) => void;
  rejectReceipt: (id: string) => void;
  deleteReceipt: (id: string) => void;
  resetDemoData: () => void;
  isLoaded: boolean;
  totalSpendKhr: number;
  totalSpendUsd: number;
  pendingCount: number;
  approvedCount: number;
  selectedReceiptForModal: ReceiptData | null;
  setSelectedReceiptForModal: (r: ReceiptData | null) => void;
}

const DemoContext = createContext<DemoContextType | undefined>(undefined);

const LOCAL_STORAGE_KEY = 'komnottra_demo_receipts_v1';
const LOCAL_STORAGE_CURR_KEY = 'komnottra_demo_currency_v1';
const LOCAL_STORAGE_RATE_KEY = 'komnottra_demo_rate_v1';
const LOCAL_STORAGE_SETTINGS_KEY = 'komnottra_demo_extraction_settings_v1';
const LOCAL_STORAGE_CATS_KEY = 'komnottra_demo_categories_v1';
const LOCAL_STORAGE_DEPTS_KEY = 'komnottra_demo_departments_v1';

export function DemoProvider({ children }: { children: ReactNode }) {
  const [receipts, setReceipts] = useState<ReceiptData[]>(INITIAL_DEMO_RECEIPTS);
  const [baseCurrency, setBaseCurrencyState] = useState<'KHR' | 'USD'>('KHR');
  const [exchangeRate, setExchangeRateState] = useState<number>(4100);
  const [extractionSettings, setExtractionSettingsState] = useState<ExtractionSettings>(DEFAULT_EXTRACTION_SETTINGS);
  const [categories, setCategoriesState] = useState<string[]>(DEFAULT_DEMO_CATEGORIES);
  const [departments, setDepartmentsState] = useState<string[]>(DEFAULT_DEMO_DEPARTMENTS);
  const [isLoaded, setIsLoaded] = useState<boolean>(false);
  const [selectedReceiptForModal, setSelectedReceiptForModal] = useState<ReceiptData | null>(null);

  // Load from localStorage on client mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setReceipts(parsed);
        }
      } else {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(INITIAL_DEMO_RECEIPTS));
      }

      const storedCurr = localStorage.getItem(LOCAL_STORAGE_CURR_KEY);
      if (storedCurr === 'KHR' || storedCurr === 'USD') {
        setBaseCurrencyState(storedCurr);
      }

      const storedRate = localStorage.getItem(LOCAL_STORAGE_RATE_KEY);
      if (storedRate && !isNaN(Number(storedRate))) {
        setExchangeRateState(Number(storedRate));
      }

      const storedSettings = localStorage.getItem(LOCAL_STORAGE_SETTINGS_KEY);
      if (storedSettings) {
        setExtractionSettingsState(JSON.parse(storedSettings));
      }

      const storedCats = localStorage.getItem(LOCAL_STORAGE_CATS_KEY);
      if (storedCats) {
        setCategoriesState(JSON.parse(storedCats));
      }

      const storedDepts = localStorage.getItem(LOCAL_STORAGE_DEPTS_KEY);
      if (storedDepts) {
        setDepartmentsState(JSON.parse(storedDepts));
      }
    } catch (e) {
      console.warn('Failed to parse demo receipts from localStorage:', e);
    } finally {
      setIsLoaded(true);
    }
  }, []);

  const saveReceiptsToStorage = (updated: ReceiptData[]) => {
    setReceipts(updated);
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated));
    } catch (e) {
      console.warn('LocalStorage save error:', e);
    }
  };

  const toggleExtractionField = (field: keyof ExtractionSettings) => {
    setExtractionSettingsState((prev) => {
      const updated = { ...prev, [field]: !prev[field] };
      try {
        localStorage.setItem(LOCAL_STORAGE_SETTINGS_KEY, JSON.stringify(updated));
      } catch (e) {
        console.warn('LocalStorage settings save error:', e);
      }
      return updated;
    });
  };

  const addCategory = (cat: string) => {
    const trimmed = cat.trim();
    if (!trimmed || categories.includes(trimmed)) return;
    const updated = [...categories, trimmed];
    setCategoriesState(updated);
    try {
      localStorage.setItem(LOCAL_STORAGE_CATS_KEY, JSON.stringify(updated));
    } catch (e) {
      console.warn('LocalStorage categories save error:', e);
    }
  };

  const removeCategory = (cat: string) => {
    const updated = categories.filter((c) => c !== cat);
    setCategoriesState(updated);
    try {
      localStorage.setItem(LOCAL_STORAGE_CATS_KEY, JSON.stringify(updated));
    } catch (e) {
      console.warn('LocalStorage categories save error:', e);
    }
  };

  const addDepartment = (dept: string) => {
    const trimmed = dept.trim();
    if (!trimmed || departments.includes(trimmed)) return;
    const updated = [...departments, trimmed];
    setDepartmentsState(updated);
    try {
      localStorage.setItem(LOCAL_STORAGE_DEPTS_KEY, JSON.stringify(updated));
    } catch (e) {
      console.warn('LocalStorage depts save error:', e);
    }
  };

  const removeDepartment = (dept: string) => {
    const updated = departments.filter((d) => d !== dept);
    setDepartmentsState(updated);
    try {
      localStorage.setItem(LOCAL_STORAGE_DEPTS_KEY, JSON.stringify(updated));
    } catch (e) {
      console.warn('LocalStorage depts save error:', e);
    }
  };

  const setBaseCurrency = (c: 'KHR' | 'USD') => {
    setBaseCurrencyState(c);
    try {
      localStorage.setItem(LOCAL_STORAGE_CURR_KEY, c);
    } catch (e) {
      console.warn('LocalStorage currency save error:', e);
    }
  };

  const setExchangeRate = (r: number) => {
    setExchangeRateState(r);
    try {
      localStorage.setItem(LOCAL_STORAGE_RATE_KEY, String(r));
    } catch (e) {
      console.warn('LocalStorage rate save error:', e);
    }
  };

  const addReceipt = (newReceipt: ReceiptData) => {
    const updated = [newReceipt, ...receipts];
    saveReceiptsToStorage(updated);
  };

  const approveReceipt = (id: string) => {
    const updated = receipts.map((r) =>
      r.id === id
        ? {
            ...r,
            status: 'APPROVED',
            approvedBy: { name: 'Demo Executive', email: 'demo@komnottra.org' },
          }
        : r
    );
    saveReceiptsToStorage(updated);
  };

  const rejectReceipt = (id: string) => {
    const updated = receipts.map((r) =>
      r.id === id ? { ...r, status: 'REJECTED' } : r
    );
    saveReceiptsToStorage(updated);
  };

  const deleteReceipt = (id: string) => {
    const updated = receipts.filter((r) => r.id !== id);
    saveReceiptsToStorage(updated);
  };

  const resetDemoData = () => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(INITIAL_DEMO_RECEIPTS));
      localStorage.setItem(LOCAL_STORAGE_SETTINGS_KEY, JSON.stringify(DEFAULT_EXTRACTION_SETTINGS));
      localStorage.setItem(LOCAL_STORAGE_CATS_KEY, JSON.stringify(DEFAULT_DEMO_CATEGORIES));
      localStorage.setItem(LOCAL_STORAGE_DEPTS_KEY, JSON.stringify(DEFAULT_DEMO_DEPARTMENTS));
      setReceipts(INITIAL_DEMO_RECEIPTS);
      setExtractionSettingsState(DEFAULT_EXTRACTION_SETTINGS);
      setCategoriesState(DEFAULT_DEMO_CATEGORIES);
      setDepartmentsState(DEFAULT_DEMO_DEPARTMENTS);
    } catch (e) {
      console.warn('LocalStorage reset error:', e);
    }
  };

  // Financial calculations
  const approvedReceipts = receipts.filter(
    (r) => r.status === 'APPROVED' || r.status === 'REIMBURSED'
  );

  const totalSpendKhr = approvedReceipts.reduce((acc, r) => {
    if (r.currency === 'USD') {
      return acc + r.total * exchangeRate;
    }
    return acc + r.total;
  }, 0);

  const totalSpendUsd = approvedReceipts.reduce((acc, r) => {
    if (r.currency === 'KHR') {
      return acc + r.total / exchangeRate;
    }
    return acc + r.total;
  }, 0);

  const pendingCount = receipts.filter((r) => r.status === 'PENDING').length;
  const approvedCount = approvedReceipts.length;

  return (
    <DemoContext.Provider
      value={{
        receipts,
        baseCurrency,
        setBaseCurrency,
        exchangeRate,
        setExchangeRate,
        extractionSettings,
        toggleExtractionField,
        categories,
        addCategory,
        removeCategory,
        departments,
        addDepartment,
        removeDepartment,
        addReceipt,
        approveReceipt,
        rejectReceipt,
        deleteReceipt,
        resetDemoData,
        isLoaded,
        totalSpendKhr,
        totalSpendUsd,
        pendingCount,
        approvedCount,
        selectedReceiptForModal,
        setSelectedReceiptForModal,
      }}
    >
      {children}
    </DemoContext.Provider>
  );
}

export function useDemo() {
  const context = useContext(DemoContext);
  if (!context) {
    throw new Error('useDemo must be used within a DemoProvider');
  }
  return context;
}

