'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryClient';
import { useWorkspaceId } from '@/hooks/useSession';
import { sendJson } from '@/lib/sendJson';
import type {
  InvoicesResponse,
  PassportResponse,
  PassportSection,
  PricesResponse,
  VatResponse,
} from '@/components/camdx/types';

async function load<T>(path: string): Promise<T> {
  const res = await fetch(`/api/camdx/${path}`, { cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw new Error(data.error || 'Could not reach CamDX.');
  return data as T;
}

/** One CamDX view for the current workspace. Only loads while `enabled` (owners, the open tab). */
function useCamdx<T>(path: 'invoices' | 'prices' | 'passport', enabled: boolean) {
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: [...queryKeys.camdx, path, workspaceId],
    queryFn: () => load<T>(path),
    enabled: enabled && !!workspaceId,
    staleTime: 60_000,
    retry: false,
  });
}

export const useGdtInvoices = (enabled: boolean) => useCamdx<InvoicesResponse>('invoices', enabled);
export const usePriceCheck = (enabled: boolean) => useCamdx<PricesResponse>('prices', enabled);
export const usePassport = (enabled: boolean) => useCamdx<PassportResponse>('passport', enabled);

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

export function useSetFixedAsset() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ receiptId, fixedAsset }: { receiptId: string; fixedAsset: boolean }) =>
      sendJson(`/api/camdx/vat/lines/${receiptId}`, 'POST', { fixedAsset }),
    onSuccess: () => refresh(),
  });
}

/** After a change: the CamDX views, and the receipt list (added invoices are receipts). */
function useRefresh() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.camdx }),
      queryClient.invalidateQueries({ queryKey: queryKeys.receipts }),
    ]);
}

export function useAddInvoices() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (ids: string[]) =>
      sendJson('/api/camdx/invoices/add', 'POST', { ids }) as Promise<{ message: string; created: string[] }>,
    onSuccess: () => refresh(),
  });
}

export interface NewGrant {
  consumerId: string;
  consumerName: string;
  purpose: string;
  scope: PassportSection[];
  days: number;
}

export function useCreateGrant() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (grant: NewGrant) =>
      sendJson('/api/camdx/grants', 'POST', grant) as Promise<{ message: string; secret: string }>,
    onSuccess: () => refresh(),
  });
}

export function useRevokeGrant() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (id: string) => sendJson(`/api/camdx/grants/${id}/revoke`, 'POST') as Promise<{ message: string }>,
    onSuccess: () => refresh(),
  });
}
