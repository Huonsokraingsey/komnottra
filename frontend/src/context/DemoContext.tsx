'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { ReceiptData } from '@/types';

export const INITIAL_DEMO_RECEIPTS: ReceiptData[] = [];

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
  addReceipts: (receipts: ReceiptData[]) => void;
  updateReceipt: (receipt: ReceiptData) => void;
  approveReceipt: (id: string) => void;
  rejectReceipt: (id: string) => void;
  deleteReceipt: (id: string) => void;
  resetDemoData: () => void;
  isLoaded: boolean;
  totalSpendKhr: number;
  totalSpendUsd: number;
  totalExpenseKhr: number;
  totalExpenseUsd: number;
  totalIncomeKhr: number;
  totalIncomeUsd: number;
  netBalanceKhr: number;
  netBalanceUsd: number;
  pendingCount: number;
  approvedCount: number;
  selectedReceiptForModal: ReceiptData | null;
  setSelectedReceiptForModal: (r: ReceiptData | null) => void;
}

const DemoContext = createContext<DemoContextType | undefined>(undefined);

const LOCAL_STORAGE_KEY = 'komnottra_demo_receipts_v2';
const LOCAL_STORAGE_CURR_KEY = 'komnottra_demo_currency_v1';
const LOCAL_STORAGE_RATE_KEY = 'komnottra_demo_rate_v1';
const LOCAL_STORAGE_SETTINGS_KEY = 'komnottra_demo_extraction_settings_v1';
const LOCAL_STORAGE_CATS_KEY = 'komnottra_demo_categories_v1';
const LOCAL_STORAGE_DEPTS_KEY = 'komnottra_demo_departments_v1';

export function DemoProvider({ children }: { children: ReactNode }) {
  const [receipts, setReceipts] = useState<ReceiptData[]>([]);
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
      // Purge legacy hardcoded demo key if present
      localStorage.removeItem('komnottra_demo_receipts_v1');

      const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          setReceipts(parsed);
        }
      } else {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify([]));
        setReceipts([]);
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

  const addReceipts = (newItems: ReceiptData[]) => {
    const updated = [...newItems, ...receipts];
    saveReceiptsToStorage(updated);
  };

  const updateReceipt = (updatedReceipt: ReceiptData) => {
    const updated = receipts.map((r) => (r.id === updatedReceipt.id ? updatedReceipt : r));
    saveReceiptsToStorage(updated);
    if (selectedReceiptForModal?.id === updatedReceipt.id) {
      setSelectedReceiptForModal(updatedReceipt);
    }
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
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify([]));
      localStorage.removeItem('komnottra_demo_receipts_v1');
      localStorage.setItem(LOCAL_STORAGE_SETTINGS_KEY, JSON.stringify(DEFAULT_EXTRACTION_SETTINGS));
      localStorage.setItem(LOCAL_STORAGE_CATS_KEY, JSON.stringify(DEFAULT_DEMO_CATEGORIES));
      localStorage.setItem(LOCAL_STORAGE_DEPTS_KEY, JSON.stringify(DEFAULT_DEMO_DEPARTMENTS));
      setReceipts([]);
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

  const expenseReceipts = approvedReceipts.filter((r) => r.type !== 'INCOME');
  const incomeReceipts = approvedReceipts.filter((r) => r.type === 'INCOME');

  const totalExpenseKhr = expenseReceipts.reduce((acc, r) => {
    if (r.currency === 'USD') {
      return acc + r.total * exchangeRate;
    }
    return acc + r.total;
  }, 0);

  const totalExpenseUsd = expenseReceipts.reduce((acc, r) => {
    if (r.currency === 'KHR') {
      return acc + r.total / exchangeRate;
    }
    return acc + r.total;
  }, 0);

  const totalIncomeKhr = incomeReceipts.reduce((acc, r) => {
    if (r.currency === 'USD') {
      return acc + r.total * exchangeRate;
    }
    return acc + r.total;
  }, 0);

  const totalIncomeUsd = incomeReceipts.reduce((acc, r) => {
    if (r.currency === 'KHR') {
      return acc + r.total / exchangeRate;
    }
    return acc + r.total;
  }, 0);

  const netBalanceKhr = totalIncomeKhr - totalExpenseKhr;
  const netBalanceUsd = totalIncomeUsd - totalExpenseUsd;

  // totalSpend matches totalExpense for backward compatibility
  const totalSpendKhr = totalExpenseKhr;
  const totalSpendUsd = totalExpenseUsd;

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
        addReceipts,
        updateReceipt,
        approveReceipt,
        rejectReceipt,
        deleteReceipt,
        resetDemoData,
        isLoaded,
        totalSpendKhr,
        totalSpendUsd,
        totalExpenseKhr,
        totalExpenseUsd,
        totalIncomeKhr,
        totalIncomeUsd,
        netBalanceKhr,
        netBalanceUsd,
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

