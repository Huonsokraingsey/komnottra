export interface ReceiptLineItem {
  name: string;
  qty: number;
  unitPrice?: number | null;
  total?: number | null;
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
  type?: 'EXPENSE' | 'INCOME';
  qty?: number | string;
  items?: ReceiptLineItem[];
}

/** One of the workspaces the signed-in user belongs to (for the workspace switcher). */
export interface WorkspaceBrief {
  id: string;
  name: string;
  role: 'OWNER' | 'MEMBER'; // the user's role in that workspace
  locked: boolean;
  isPlanOwner: boolean; // the workspace runs on this user's plan
}

/** The signed-in user. Role, department and workspace are for the workspace they're working in now. */
export interface CurrentUser {
  userId: string;
  email: string;
  name: string;
  role?: 'OWNER' | 'MEMBER' | null;
  department?: string | null;
  workspaceId?: string | null;
  workspaceName?: string | null;
  workspaceLocked: boolean;
  isPlanOwner: boolean;
  workspaces: WorkspaceBrief[];
}

/** A pending invite as the owner sees it on the Team page. */
export interface PendingInvite {
  id: string;
  email: string;
  role: 'OWNER' | 'MEMBER';
  status: string;
  invitedBy?: string | null;
  expiresAt?: string | null;
  isExpired: boolean;
}

/** A pending invite addressed to the signed-in user (onboarding). */
export interface MyInvite {
  id: string;
  workspaceName: string;
  invitedBy?: string | null;
  role: 'OWNER' | 'MEMBER';
  expiresAt?: string | null;
}

export interface WorkspaceSettings {
  id?: string;
  name: string;
  baseCurrency: 'KHR' | 'USD';
  exchangeRate: number;
  rateMode: string;
  flagMissingTin: boolean;
  // Company details printed on GDT reports
  companyTin?: string;
  companyAddress?: string;
  nameKm?: string;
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
  type?: 'EXPENSE' | 'INCOME';
  items?: ReceiptLineItem[];
  qty?: number | string;
}

export const CATEGORY_COLORS = [
  'var(--brand)', // Burgundy
  'var(--gold)', // Gold
  'var(--teal)', // Teal
  '#2563EB', // Blue
  '#8B5CF6', // Purple
  '#EC4899', // Pink
  'var(--success)', // Emerald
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
};


export type PlanKey = 'FREE' | 'SMART' | 'GROWTH' | 'ENTERPRISE';

/** A pricing plan as defined in backend/app/core/plans.py (null = unlimited / custom price). */
export interface Plan {
  key: PlanKey;
  name: string;
  price: number | null;
  receipts: number | null;
  workspaces: number | null;
  users: number | null;
  features: string[];
  popular: boolean;
}

/** One of the plan owner's workspaces, with this billing period's receipts (only the owner sees these). */
export interface PlanWorkspace {
  id: string;
  name: string;
  locked: boolean;
  receiptsUsed: number;
}

/**
 * Where the plan owner stands with paying (dates are YYYY-MM-DD, Cambodia time).
 * free: nothing to pay. active: paid. due_soon: the next period isn't paid and starts within 7 days.
 */
export interface PlanBilling {
  status: 'free' | 'active' | 'due_soon';
  paidUntil: string | null;
  renewsOn: string;
  renewalPlan: PlanKey;
  renewalPlanName: string;
  renewalPriceCents: number | null; // null: priced per customer (Enterprise)
  nextPlan: { plan: PlanKey; planName: string } | null; // a cheaper plan already paid for the next period
  ended: { plan: PlanKey; planName: string; on: string } | null; // a paid plan that ran out unpaid
}

/**
 * The workspace owner's plan and usage in their current billing period (null limit = unlimited).
 * Receipts are shared by all the owner's workspaces; users are per workspace.
 */
export interface PlanUsage {
  plan: PlanKey;
  planName: string;
  periodStart: string;
  periodEnd: string;
  receiptsUsed: number;
  receiptsLimit: number | null;
  workspaceReceiptsUsed: number;
  usersUsed: number;
  usersLimit: number | null;
  workspacesUsed: number;
  workspacesLimit: number | null;
  resetsOn: string; // the next billing date
  locked: boolean;
  isPlanOwner: boolean;
  canChooseActive: boolean;
  workspaces: PlanWorkspace[] | null;
  billing: PlanBilling | null; // only for the plan owner
}

/** A person in the workspace, as listed on the Team page. */
export interface WorkspaceMember {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  role: 'OWNER' | 'MEMBER';
  department: string | null;
  isPlanOwner: boolean; // the workspace runs on this person's plan; they can't be removed
}

/** A pending receipt as shown in the Approvals queue. */
export interface ApprovalItem {
  id: string;
  vendor: string;
  claimant: string;
  date: string;
  category: string;
  total: number;
  currency: string;
  vat: number;
  flag: string;
  note: string;
  imageUrl: string;
}
