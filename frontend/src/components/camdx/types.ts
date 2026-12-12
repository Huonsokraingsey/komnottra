/** Shapes the backend's /api/camdx/vat routes send (app/services/vat_refund.py). */

export interface CamdxCompany {
  organizationId: string;
  tin: string;
  name: string;
  taxStatus: string;
  businessStatus: string;
}

/** VAT refund preparation (app/services/vat_refund.py). */
export type VatLineStatus = 'ok' | 'fix' | 'no';
export type VatBox = '05' | '06' | '07' | '08' | '09' | '10' | '11' | '12' | '13' | '14' | '15' | '16' | '17' | '18';

export interface VatCheck {
  code: string;
  level: 'ok' | 'warn' | 'fail' | 'info';
  label: string;
  message: string;
  source: string;
}

export interface VatLine {
  receiptId: string;
  date: string;
  ref: string;
  supplier: { name: string; tin: string; officialName: string | null };
  description: string;
  qty: number;
  currency: string;
  net: number;
  vat: number;
  total: number;
  gdtRef: string | null;
  gdtDocumentId: string | null;
  fromEInvoice: boolean;
  approval: 'PENDING' | 'APPROVED';
  fixedAsset: boolean;
  photos: number;
  status: VatLineStatus;
  counts: boolean;
  checks: VatCheck[];
}

export interface VatFiled {
  id: string;
  period: string;
  choice: 'REFUND' | 'CARRY_FORWARD';
  status: 'FILED' | 'SUBMITTED';
  reference: string | null;
  filedAt: string | null;
  decisionDue: string | null;
  boxes: Record<VatBox, number>;
  lines: {
    receiptId: string;
    ref: string;
    supplier: string;
    tin: string;
    vat: number;
    result: 'accepted' | null;
    resultMessage: string | null;
  }[];
  result: {
    held: { receiptId: string; ref: string; supplier: string; vat: number; status: VatLineStatus; reason: string }[];
    refundAsked: number;
    accepted: number;
    message: string;
  } | null;
  simulated: boolean;
}

export interface VatResponse {
  company: CamdxCompany;
  enterprise: { name: string; activity: string; address: string; phone: string; email: string };
  period: string;
  periods: string[];
  dueDate: string;
  paperDueDate: string;
  lines: VatLine[];
  sales: {
    declared: boolean;
    invoices: number;
    zeroRated: number;
    taxedNet: number;
    taxedVat: number;
    documents: { ref: string; date: string; net: number; vat: number; buyer: string; zeroRated: boolean }[];
  };
  boxes: Record<VatBox, number>;
  boxLabels: Record<VatBox, string>;
  summary: {
    claimable: number;
    waitingApproval: number;
    toFix: number;
    notCreditable: number;
    lines: Record<VatLineStatus, number>;
    outputVat: number;
    credit: number;
    toPay: number;
  };
  filed: VatFiled | null;
  refund: VatRefundEligibility;
  bases: Record<VatRefundBasis, string>;
  preReview: VatPreReview;
  reminders: { level: 'info' | 'warning' | 'urgent'; message: string }[];
  simulated: string[];
}

export type VatRefundBasis = 'EXPORTER' | 'QIP';

/** May this month's return ask for a refund (box 17), or must the credit carry forward (box 18)? */
export interface VatRefundEligibility {
  eligible: boolean;
  basis: VatRefundBasis | null;
  creditMonths: number;
  monthsNeeded: number;
  creditSince: string | null;
  eligibleFrom: string | null;
  askBy: string | null;
  late: boolean;
  reason: string;
}

/** What GDT's desk review would check by hand, already done. */
export interface VatPreReview {
  claimed: number;
  claimedVat: number;
  matched: number;
  manual: number;
  checksRun: number;
  heldBack: { count: number; vat: number; toFix: number; notCreditable: number };
  items: {
    ref: string;
    date: string;
    supplier: string;
    tin: string;
    gdtRef: string | null;
    gdtDocumentId: string | null;
    net: number;
    vat: number;
    evidence: Partial<Record<'tin' | 'invoice' | 'amounts' | 'declared' | 'patent', string>>;
  }[];
  sources: { service: string; requestId: string | null; summary: string }[];
  leftForGdt: string[];
}
