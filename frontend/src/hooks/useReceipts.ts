'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryClient';
import { useWorkspaceId } from '@/hooks/useSession';
import type { ReceiptData } from '@/types';

async function fetchReceipts(): Promise<ReceiptData[]> {
  const res = await fetch('/api/receipts', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok || !data.success) throw new Error(data.error || 'Failed to load receipts.');
  return data.receipts || [];
}

/**
 * Every receipt in the workspace, shared by Home, Approvals, Export and Archive.
 * Refreshes on tab focus and every minute while the app is open, so receipts
 * submitted from other devices show up without reloading the page.
 */
export function useReceipts() {
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: [...queryKeys.receipts, workspaceId],
    queryFn: fetchReceipts,
    enabled: !!workspaceId,
    refetchInterval: 60_000,
  });
}

/** Re-fetches the receipt list. Call after creating, editing, approving or deleting. */
export function useRefreshReceipts() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.receipts });
}

const NO_RECEIPTS: ReceiptData[] = [];

/** Just the receipt list (empty while loading). */
export function useReceiptList(): ReceiptData[] {
  return useReceipts().data ?? NO_RECEIPTS;
}
