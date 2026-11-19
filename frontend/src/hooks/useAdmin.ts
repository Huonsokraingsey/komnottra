'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { sendJson } from '@/lib/sendJson';
import type {
  AdminCheckout, AdminCustomer, AdminCustomerDetail, AdminOverview, AdminPayment, AdminPreview, PlanKey,
} from '@/types';

const ADMIN = ['admin'] as const;

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data as T;
}

export function useAdminOverview() {
  return useQuery({ queryKey: [...ADMIN, 'overview'], queryFn: () => getJson<AdminOverview>('/api/admin/overview') });
}

export interface CustomerFilters {
  q: string;
  plan: string;
  status: string;
}

export function useAdminCustomers(filters: CustomerFilters) {
  const query = new URLSearchParams(Object.entries(filters).filter(([, v]) => v) as [string, string][]);
  return useQuery({
    queryKey: [...ADMIN, 'customers', filters],
    queryFn: async () =>
      (await getJson<{ customers: AdminCustomer[] }>(`/api/admin/customers${query.size ? `?${query}` : ''}`)).customers,
    placeholderData: keepPreviousData, // keep the list on screen while a new search loads
  });
}

export function useAdminCustomer(id: string) {
  return useQuery({
    queryKey: [...ADMIN, 'customer', id],
    queryFn: () => getJson<AdminCustomerDetail>(`/api/admin/customers/${id}`),
    enabled: !!id,
  });
}

export function useAdminPayments() {
  return useQuery({
    queryKey: [...ADMIN, 'payments'],
    queryFn: () => getJson<{ payments: AdminPayment[]; review: AdminCheckout[] }>('/api/admin/payments'),
  });
}

/** Any admin change: afterwards every admin list is loaded again (they all show plans and payments). */
function useAdminAction<V>(run: (vars: V) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSettled: () => queryClient.invalidateQueries({ queryKey: ADMIN }),
  });
}

export interface PaymentInput {
  plan: PlanKey;
  when: 'now' | 'next'; // now: start a plan or upgrade; next: next month
  gift: boolean; // a free month
  priceCents: number | null; // Enterprise: the monthly price agreed
  receipts: number | null; // Enterprise: receipts each month
  workspaces: number | null; // Enterprise: workspaces
  reference?: string;
  note?: string;
}

/** What recording would do and cost, re-checked as the form changes (nothing is saved). */
export function usePaymentPreview(userId: string, input: Pick<PaymentInput, 'plan' | 'when' | 'gift' | 'priceCents'> | null) {
  return useQuery({
    queryKey: [...ADMIN, 'preview', userId, input],
    queryFn: async () => {
      const data = await sendJson(`/api/admin/customers/${userId}/preview`, 'POST', input);
      return { preview: (data.preview ?? null) as AdminPreview | null, problem: (data.problem ?? '') as string };
    },
    enabled: !!input,
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
}

export function useRecordPayment(userId: string) {
  return useAdminAction((v: PaymentInput) => sendJson(`/api/admin/customers/${userId}/payments`, 'POST', v));
}

export function useEditDeal(userId: string) {
  return useAdminAction((v: { which: 'this' | 'next'; receipts: number; workspaces: number }) =>
    sendJson(`/api/admin/customers/${userId}/deal`, 'POST', v)
  );
}

export function useEndPlan(userId: string) {
  return useAdminAction((reason: string) => sendJson(`/api/admin/customers/${userId}/end-plan`, 'POST', { reason }));
}

export function useResendPaymentEmail() {
  return useAdminAction((paymentId: string) => sendJson(`/api/admin/payments/${paymentId}/resend-email`, 'POST'));
}

export function useMarkRefunded() {
  return useAdminAction((v: { id: string; note: string }) =>
    sendJson(`/api/admin/payments/${v.id}/refund`, 'POST', { note: v.note })
  );
}

export function useMarkCheckoutHandled() {
  return useAdminAction((v: { id: string; note: string }) =>
    sendJson(`/api/admin/checkouts/${v.id}/handled`, 'POST', { note: v.note })
  );
}
