export interface ReceiptLineItem {
  name: string;
  qty: number;
  unitPrice?: number | null;
  total?: number | null;
}

/** One page of a receipt (a photo), with how far it's turned. Page 1 comes first. */
export interface ReceiptPhoto {
  id: string;
  url: string;
  rotation?: number;
}

/**
 * Photos uploaded on the Scan page but not read yet: private to the uploader. A stack is
 * the pages of one receipt (at most 3), page 1 first; most stacks are a single photo.
 */
export interface TrayStack {
  id: string;
  photos: ReceiptPhoto[];
}

/**
 * The supplier check through CamDX (backend app/services/supplier_check.py): is the TIN
 * registered with the General Department of Taxation, and does the shop name match?
 * Advice for the reviewer only; it never blocks anything.
 */
export type SupplierCheckStatus = 'verified' | 'mismatch' | 'inactive' | 'not_found' | 'unverified';

export interface SupplierCheckNote {
  level: 'ok' | 'warning' | 'info';
  code: string;
  message: string;
  source: string; // the agency that holds the data, e.g. "Ministry of Tourism"
}

export interface SupplierCheck {
  status: SupplierCheckStatus;
  message: string;
  tin: string;
  checkedAt: string; // ISO, UTC
  supplier: { name: string; organizationId: string; registrationNumber?: string | null } | null;
  notes: SupplierCheckNote[];
  requestId?: string | null; // CamDX's id for the answer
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
  photos: ReceiptPhoto[]; // page 1 first
  rawExtractedJson?: string | null;
  claimant?: { name: string; email: string };
  approvedBy?: { name: string; email: string };
  type?: 'EXPENSE' | 'INCOME';
  qty?: number | string;
  items?: ReceiptLineItem[];
  supplierCheck?: SupplierCheck | null; // null: never checked (e.g. CamDX off)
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
  isAdmin?: boolean; // Komnottra staff (ADMIN_EMAILS): sees the Admin page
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

/** The National Bank of Cambodia's official USD->KHR rate, as last fetched. */
export interface NbcRate {
  rate: number;
  date: string; // YYYY-MM-DD: the day NBC set it for
  source: string;
  fetchedAt: string;
}

export interface WorkspaceSettings {
  id?: string;
  name: string;
  baseCurrency: 'KHR' | 'USD';
  exchangeRate: number;
  /** NBC_AUTO: follows the NBC rate ("NBC live"). MANUAL: the owner's own rate. */
  rateMode: 'NBC_AUTO' | 'MANUAL';
  nbcRate?: NbcRate | null;
  flagMissingTin: boolean;
  // Company details printed on GDT reports
  companyTin?: string;
  /** May ask for a VAT refund any month as an exporter or a QIP; null: after 3+ months of credit. */
  vatRefundBasis?: 'EXPORTER' | 'QIP' | null;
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
  onlinePayment: boolean; // pay in the app by KHQR; false = customers contact us to pay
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

/** One paid plan and what paying for it today means (from /api/billing/options). */
export interface PaymentOption {
  plan: PlanKey;
  planName: string;
  priceCents: number | null;
  current: boolean;
  kind: 'NEW' | 'UPGRADE' | 'RENEWAL' | null;
  amountCents: number | null;
  coversFrom: string | null;
  coversTo: string | null;
  unavailable: string | null; // why it can't be paid now
}

/**
 * One "Pay" click: the KHQR to scan and where the payment stands.
 * NEEDS_REVIEW: the money arrived but couldn't be applied automatically (we sort it out by hand).
 */
export interface Checkout {
  id: string;
  status: 'PENDING' | 'PAID' | 'EXPIRED' | 'FAILED' | 'NEEDS_REVIEW' | 'RESOLVED';
  providerStatus: string | null; // "scanned": the customer is confirming in their bank app
  plan: PlanKey;
  planName: string;
  kind: 'NEW' | 'UPGRADE' | 'RENEWAL';
  amountCents: number;
  qrString: string | null;
  checkoutUrl: string | null;
  expiresAt: string | null;
  reference: string | null; // KMN-…, once paid
}

/** A payment in the plan owner's history. */
export interface PaymentRow {
  id: string;
  reference: string;
  paidAt: string | null;
  kind: 'NEW' | 'UPGRADE' | 'RENEWAL';
  plan: PlanKey;
  planName: string;
  amountCents: number;
  coversFrom: string;
  coversTo: string;
  refunded?: boolean; // the money was sent back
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

/**
 * A read receipt that isn't submitted yet. Saved on the server as soon as it's read,
 * visible only to the person who read it. Dates are YYYY-MM-DD.
 */
export interface DraftReceipt {
  id: string;
  photos: ReceiptPhoto[]; // page 1 first; only their rotation can be changed
  payee: string;
  receiptNo: string;
  date: string;
  total: number;
  currency: 'KHR' | 'USD';
  vat: number;
  vendorTin: string;
  category: string;
  department: string;
  description: string;
  type: 'EXPENSE' | 'INCOME';
  isReviewed?: boolean;
  qty?: number | string;
  items?: ReceiptLineItem[];
  warning?: string | null; // from the scan, e.g. "We couldn't read the shop name or the total"
  supplierCheck?: SupplierCheck | null;
  scannedAt?: string | null;
}

// ---------------------------------------------------------------------------
// Admin page (/admin). Dates are YYYY-MM-DD, times are ISO in UTC.
// ---------------------------------------------------------------------------

/** free: never paid · ended: a paid plan ran out · active: paid · due_soon: renews within 7 days, unpaid */
export type AccountStatus = 'free' | 'ended' | 'active' | 'due_soon';

export interface AdminCustomer {
  id: string;
  email: string;
  name: string;
  plan: PlanKey;
  planName: string;
  status: AccountStatus;
  renewsOn: string | null;
  renewalPlan: PlanKey | null;
  endedPlan: PlanKey | null;
  endedOn: string | null;
  receiptsUsed: number;
  receiptLimit: number | null; // null = unlimited
  workspaces: number;
  workspaceLimit: number | null;
  hasDeal: boolean; // Enterprise with its deal set
  signedUpAt: string | null;
}

export interface AdminPayment {
  id: string;
  reference: string; // KMN-…
  userId: string;
  email: string | null;
  name: string | null;
  plan: PlanKey;
  planName: string;
  kind: 'NEW' | 'RENEWAL' | 'UPGRADE';
  amountCents: number;
  gift: boolean; // a free month ($0)
  provider: string;
  online: boolean;
  providerRef: string | null;
  coversFrom: string;
  coversTo: string;
  note: string | null;
  paidAt: string | null;
  emailStatus: 'sent' | 'none' | 'retrying' | 'failed';
  status: 'PAID' | 'REFUNDED';
  refundedAt: string | null;
  refundedBy: string | null;
  refundNote: string | null; // how it was refunded, e.g. "sent back via ABA, ref 8812"
}

export interface AdminCheckout {
  id: string;
  userId: string;
  email: string | null;
  name: string | null;
  plan: PlanKey;
  planName: string;
  kind: string;
  amountCents: number;
  status: string;
  problem: string | null;
  provider: string;
  providerPaymentId: string | null;
  handledNote: string | null;
  handledBy: string | null;
  handledAt: string | null;
  createdAt: string | null;
}

export interface AdminAction {
  id: string;
  admin: string;
  action: 'PAYMENT' | 'DEAL' | 'END_PLAN' | 'REFUND' | 'RESEND_EMAIL' | 'CHECKOUT_HANDLED';
  userId: string | null;
  userEmail: string | null;
  summary: string;
  details: Record<string, unknown> | null;
  createdAt: string | null;
}

export interface AdminOverview {
  today: string;
  customers: number;
  plans: Record<PlanKey, number>;
  month: {
    label: string;
    receivedCents: number;
    onlineCents: number;
    manualCents: number;
    payments: number;
    signUps: number;
    receiptsScanned: number;
  };
  attention: {
    review: AdminCheckout[];
    unsentEmails: AdminPayment[];
    endingSoon: AdminCustomer[];
  };
}

/** An Enterprise deal: what's agreed for one month. */
export interface AdminDeal {
  receipts: number | null; // each month
  workspaces: number | null;
  priceCents: number | null; // the monthly price agreed (null for a free month)
}

/** What recording a payment would do, before doing it. */
export interface AdminPreview {
  kind: 'NEW' | 'UPGRADE' | 'RENEWAL';
  plan: PlanKey;
  planName: string;
  amountCents: number | null; // null: Enterprise without a price yet
  coversFrom: string;
  coversTo: string;
  headline: string;
  breakdown: string[]; // how an upgrade's amount is worked out
}

export interface AdminCustomerDetail {
  customer: AdminCustomer;
  today: string;
  thisMonth: {
    from: string;
    to: string;
    plan: PlanKey;
    planName: string;
    billingDay: number;
    deal: AdminDeal | null; // Enterprise only
    payments: AdminPayment[]; // what pays for this month
    receiptsUsed: number;
    receiptLimit: number | null;
    workspaceLimit: number | null;
    userLimit: number | null;
    upgradeTo: PlanKey[]; // bigger plans they can move to now (from Free: start a plan)
  };
  /** null on Free: there's no next month to pay. */
  nextMonth: {
    from: string;
    to: string;
    paid: boolean;
    plan: PlanKey | null;
    planName: string | null;
    deal: AdminDeal | null;
    payments: AdminPayment[];
  } | null;
  workspaces: {
    id: string;
    name: string;
    locked: boolean;
    members: number;
    pendingInvites: number;
    receiptsThisPeriod: number;
    createdAt: string | null;
  }[];
  payments: AdminPayment[];
  checkouts: AdminCheckout[];
  actions: AdminAction[];
}
