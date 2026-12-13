'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryClient';
import { useWorkspaceId } from '@/hooks/useSession';
import { sendJson } from '@/lib/sendJson';
import type { VatForm, VatRefundBasis, VatResponse } from '@/components/camdx/types';

async function load<T>(path: string): Promise<T> {
  const res = await fetch(`/api/camdx/${path}`, { cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw new Error(data.error || 'Could not reach CamDX.');
  return data as T;
}

/** One month of VAT checks and the VAT 200 boxes. No month: the latest with purchases. */
export function useVat(period: string | null) {
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: [...queryKeys.camdx, 'vat', workspaceId, period],
    queryFn: () => load<VatResponse>(period ? `vat?period=${period}` : 'vat'),
    enabled: !!workspaceId,
    staleTime: 60_000,
    retry: false,
  });
}

/** The month's Form VAT 200, filled in, with the owner's saved changes and what to check. */
export function useVatForm(period: string) {
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: [...queryKeys.camdx, 'vat-form', workspaceId, period],
    queryFn: () => load<VatForm & { success: boolean }>(`vat/${period}/form`),
    enabled: !!workspaceId,
    staleTime: 30_000,
    retry: false,
  });
}

export function useSaveVatForm(period: string) {
  const queryClient = useQueryClient();
  const workspaceId = useWorkspaceId();
  return useMutation({
    mutationFn: (fields: Record<string, string>) =>
      sendJson(`/api/camdx/vat/${period}/form`, 'POST', { fields }) as Promise<VatForm & { message: string }>,
    onSuccess: (data) => queryClient.setQueryData([...queryKeys.camdx, 'vat-form', workspaceId, period], data),
  });
}

/** After a change: the VAT view, and the receipt list. */
function useRefresh() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.camdx }),
      queryClient.invalidateQueries({ queryKey: queryKeys.receipts }),
    ]);
}

export function useFileVat() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ period, choice }: { period: string; choice: 'REFUND' | 'CARRY_FORWARD' }) =>
      sendJson(`/api/camdx/vat/${period}/file`, 'POST', { choice }) as Promise<{ message: string }>,
    onSuccess: () => refresh(),
  });
}

export function useWithdrawVat() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (period: string) =>
      sendJson(`/api/camdx/vat/${period}/withdraw`, 'POST') as Promise<{ message: string }>,
    onSuccess: () => refresh(),
  });
}

/** Exporter or QIP: may ask for a refund in any month with a credit. Null: after 3+ months. */
export function useSetRefundBasis() {
  const refresh = useRefresh();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (basis: VatRefundBasis | null) => sendJson('/api/camdx/vat/basis', 'POST', { basis }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.workspace });
      return refresh();
    },
  });
}

export function useSetFixedAsset() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ receiptId, fixedAsset }: { receiptId: string; fixedAsset: boolean }) =>
      sendJson(`/api/camdx/vat/lines/${receiptId}`, 'POST', { fixedAsset }),
    onSuccess: () => refresh(),
  });
}
