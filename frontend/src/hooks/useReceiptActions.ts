'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryClient';

/** Fields that can be changed on a receipt (all optional; only sent fields change). */
export interface ReceiptChanges {
  payee?: string;
  receiptNo?: string;
  date?: string;
  total?: number;
  currency?: string;
  vat?: number;
  vendorTin?: string;
  expenseCode?: string;
  department?: string;
  description?: string;
  items?: unknown[];
  qty?: number | string;
  type?: 'INCOME' | 'EXPENSE';
  status?: 'PENDING' | 'APPROVED' | 'REJECTED';
}

/** What an owner can do with a receipt's status: decide it, or send it back to waiting. */
export type DecisionAction = 'approve' | 'reject' | 'pending';

const STATUS_FOR: Record<DecisionAction, 'APPROVED' | 'REJECTED' | 'PENDING'> = {
  approve: 'APPROVED',
  reject: 'REJECTED',
  pending: 'PENDING',
};

async function send(method: 'PATCH' | 'DELETE', url: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  // The backend decides who may do what; its reason is shown as the error.
  if (!res.ok || !data.success) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

/** After any receipt change, refresh the list (and everything built from it). */
function useRefreshAfterChange() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.receipts });
}

/** Edit a receipt, optionally approving it at the same time (status: 'APPROVED'). */
export function useUpdateReceipt() {
  const refresh = useRefreshAfterChange();
  return useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: ReceiptChanges }) =>
      send('PATCH', '/api/receipts', { id, ...changes }),
    onSuccess: () => refresh(),
  });
}

/** Approve, reject or send back to waiting one receipt (owners only), whatever its status now. */
export function useReceiptDecision() {
  const refresh = useRefreshAfterChange();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: DecisionAction }) =>
      send('PATCH', '/api/receipts', { id, status: STATUS_FOR[action] }),
    onSuccess: () => refresh(),
  });
}

/** Approve, reject or send back to waiting several receipts at once (owners only). */
export function useBatchDecision() {
  const refresh = useRefreshAfterChange();
  return useMutation({
    mutationFn: ({ ids, action }: { ids: string[]; action: DecisionAction }) =>
      send('PATCH', '/api/receipts', { ids, status: STATUS_FOR[action] }),
    onSuccess: () => refresh(),
  });
}

/** Delete a receipt (owners: any; members: their own pending ones). */
export function useDeleteReceipt() {
  const refresh = useRefreshAfterChange();
  return useMutation({
    mutationFn: (id: string) => send('DELETE', `/api/receipts?id=${encodeURIComponent(id)}`),
    onSuccess: () => refresh(),
  });
}
