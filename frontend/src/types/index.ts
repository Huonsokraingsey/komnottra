export interface StagedReceipt {
  id: string;
  file: File;
  previewUrl: string;
  name: string;
  size: number;
}

export interface ReceiptData {
  id: string;
  no?: number;
  date: string;
  receiptNo: string | null;
  payee: string;
  vendorTin: string | null;
  description: string | null;
  department: string | null;
  project: string | null;
  expenseCode: string | null;
  paymentMethod: string | null;
  currency: string;
  rate: number;
  amountExclVat: number;
  vat: number;
  total: number;
  totalBaseEquiv: number;
  status: string;
  approvedById?: string | null;
  imageUrl: string;
  rawExtractedJson?: string | null;
  claimant?: { name: string; email: string };
  approvedBy?: { name: string; email: string };
}

export interface CurrentUser {
  userId: string;
  email: string;
  name: string;
  role: 'OWNER' | 'MEMBER';
  department?: string;
  workspaceId?: string;
  workspaceName?: string;
  inviteCode?: string;
}

export interface WorkspaceSettings {
  id?: string;
  name: string;
  baseCurrency: 'KHR' | 'USD';
  exchangeRate: number;
  rateMode: string;
  flagMissingTin: boolean;
  inviteCode?: string;
  columns: Array<{ id: string; key: string; label: string; isVisible: boolean; isRequired: boolean; order: number }>;
  expenseCodes: string[];
  departments: string[];
}

export interface EditFormData {
  payee: string;
  receiptNo: string;
  date: string;
  total: string;
  currency: 'KHR' | 'USD';
  vat: string;
  vendorTin: string;
  expenseCode: string;
  department: string;
  description: string;
}

export interface ReviewFormData {
  vendor: string;
  receiptNo: string;
  date: string;
  total: string;
  currency: 'KHR' | 'USD';
  vat: string;
  vendorTin: string;
  category: string;
  department: string;
  note: string;
  imageUrl: string;
  confidence: number;
}

export interface BatchProgress {
  current: number;
  total: number;
  statusText: string;
}

export const CATEGORY_COLORS = [
  '#7A222B', // Burgundy
  '#E8BA5A', // Gold
  '#0D9488', // Teal
  '#2563EB', // Blue
  '#8B5CF6', // Purple
  '#EC4899', // Pink
  '#10B981', // Emerald
  '#F97316', // Orange
  '#6366F1', // Indigo
  '#64748B', // Slate
];

export const TRANSLATIONS = {
  en: {
    greeting: 'Welcome back',
    spendingLabel: 'SPENDING',
    usdSub: 'Includes USD receipts, converted at active rate',
    typingSaved: 'hours of manual entry saved',
    scanReceipt: 'Scan receipt',
    scanDesc: 'Webcam or phone camera',
    uploadFiles: 'Upload files',
    uploadDesc: 'Photo, PDF or KHQR screenshot',
    recentReceipts: 'Recent receipts',
    seeAll: 'See all',
    receiptsCount: 'Receipts',
    toReview: 'To review',
    approved: 'Approved',
    openApprovals: 'Open approvals',
    autoRead: 'auto-read',
    spendingByCategory: 'Spending by category',
    rielTotal: 'riel total',
    transportTip: 'Live dual-currency tracking with active conversion rate.',
    home: 'Home',
    approvals: 'Approvals',
    reports: 'Reports',
    archive: 'Archive',
    settings: 'Settings',
    exportExcel: 'Export to Excel (.xlsx)',
    reviewReceipt: 'Review receipt',
    fieldsNeedCheck: 'fields need your check',
    approveAddReport: 'Approve and add to report',
    retake: 'Retake',
  },
  km: {
    greeting: 'សួស្តី',
    spendingLabel: 'ការចំណាយ',
    usdSub: 'រួមបញ្ចូលវិក្កយបត្រដុល្លារ ប្តូរតាមអត្រាកំណត់',
    typingSaved: 'ម៉ោងចំណេញពីការបញ្ចូលទិន្នន័យ',
    scanReceipt: 'ស្កេនវិក្កយបត្រ',
    scanDesc: 'កាមេរ៉ាកុំព្យូទ័រ ឬទូរស័ព្ទ',
    uploadFiles: 'បញ្ចូលឯកសារ',
    uploadDesc: 'រូបថត, PDF ឬ រូបថតអេក្រង់ KHQR',
    recentReceipts: 'វិក្កយបត្រថ្មីៗ',
    seeAll: 'មើលទាំងអស់',
    receiptsCount: 'វិក្កយបត្រសរុប',
    toReview: 'ត្រូវត្រួតពិនិត្យ',
    approved: 'បានអនុម័ត',
    openApprovals: 'រង់ចាំអនុម័ត',
    autoRead: 'ស្កេនស្វ័យប្រវត្ត',
    spendingByCategory: 'ការចំណាយតាមប្រភេទ',
    rielTotal: 'រៀលសរុប',
    transportTip: 'តាមដានការចំណាយជាក់ស្តែង និងប្តូរប្រាក់តាមអត្រាកំណត់។',
    home: 'ទំព័រដើម',
    approvals: 'ការអនុម័ត',
    reports: 'របាយការណ៍',
    archive: 'បណ្ណសារ',
    settings: 'ការកំណត់',
    exportExcel: 'ទាញយក Excel (.xlsx)',
    reviewReceipt: 'ត្រួតពិនិត្យវិក្កយបត្រ',
    fieldsNeedCheck: 'ចន្លោះទាមទារការផ្ទៀងផ្ទាត់',
    approveAddReport: 'អនុម័ត និងបញ្ចូលក្នុងរបាយការណ៍',
    retake: 'ថតឡើងវិញ',
  },
};

