/** Shapes the backend's /api/camdx/* routes send (app/services/gdt_invoices.py, market_prices.py, credit_passport.py). */

export interface CamdxCompany {
  organizationId: string;
  tin: string;
  name: string;
  taxStatus: string;
  businessStatus: string;
}

export interface InvoiceLine {
  name: string;
  qty: number;
  unitPrice: number;
  total: number;
}

export interface GdtInvoice {
  id: string;
  direction: 'purchase' | 'sale';
  ref: string;
  date: string;
  counterparty: { id: string; name: string; tin: string };
  currency: string;
  net: number;
  vat: number;
  total: number;
  lines: InvoiceLine[];
  documentStatus: string;
  verifiedBy: string | null;
  filed: { period: string; status: string } | null;
  inBooks: { receiptId: string; status: string; label: string; linked: boolean } | null;
}

export interface InvoicesResponse {
  company: CamdxCompany;
  purchases: GdtInvoice[];
  sales: GdtInvoice[];
  summary: {
    purchasesMissing: number;
    purchasesMissingTotal: number;
    vatToClaim: number;
    salesMissing: number;
    salesNotFiled: number;
    currency: string;
  };
}

export interface PatentState {
  status: 'active' | 'expired' | 'none';
  label: string;
  validUntil?: string | null;
}

export interface PriceItem {
  name: string;
  key: string;
  qty: number;
  unit: number;
  date: string;
  supplier: string;
  source: 'receipt' | 'einvoice';
  ref: string;
  receiptId: string | null;
  documentId: string | null;
  market: { median: number | null; min: number | null; max: number | null; n: number };
  diffPct: number | null;
  verdict: 'above' | 'below' | 'fair' | null;
  overpaid: number;
  sellers: {
    id: string;
    name: string;
    tin: string;
    area: string;
    medianPrice: number | null;
    invoices: number;
    patent: PatentState;
    yours: boolean;
  }[];
  makers: { id: string; name: string; product: string; productCode: string; area: string; patent: PatentState }[];
  recall: {
    type: string;
    product: string;
    maker: string;
    batch: string;
    issuedOn: string;
    notice: string;
    afterPurchase: boolean;
  } | null;
}

export interface PricesResponse {
  company: CamdxCompany;
  items: PriceItem[];
  summary: { items: number; compared: number; above: number; overpaid: number; recalls: number; currency: string };
}

export type PassportSection = 'identity' | 'compliance' | 'sales' | 'purchases' | 'books';

export interface Passport {
  asOf: string;
  scope: PassportSection[];
  company: { tin: string; name: string };
  identity?: { tin: string; name: string; taxStatus: string; businessStatus: string; area: string; source: string };
  compliance?: {
    patent: { status: string; year: number | null; validUntil: string | null; daysLeft: number | null };
    licences: { type: string; number: string; status: string; expires: string | null; issuer: string }[];
    source: string;
  };
  sales?: { currency: string; months: { month: string; invoices: number; total: number; vat: number }[]; source: string };
  purchases?: {
    currency: string;
    months: { month: string; invoices: number; total: number; fromRegistered: number }[];
    source: string;
  };
  books?: {
    currency: string;
    months: { month: string; spending: number; income: number }[];
    verifiedShare: number | null;
    source: string;
  };
  signals: { level: 'ok' | 'warning' | 'info'; text: string }[];
}

export interface Grant {
  id: string;
  consumerId: string;
  consumerName: string;
  purpose: string | null;
  scope: PassportSection[];
  state: 'active' | 'expired' | 'revoked';
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
  accesses: { at: string; ok: boolean; status: number | null; summary: string; requestId: string | null }[];
}

export interface PassportResponse {
  passport: Passport;
  sections: PassportSection[];
  grants: Grant[];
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
  reminders: { level: 'info' | 'warning' | 'urgent'; message: string }[];
  simulated: string[];
}
