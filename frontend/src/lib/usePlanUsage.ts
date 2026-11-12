'use client';

import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryClient';
import { useWorkspaceId } from '@/hooks/useSession';
import type { PlanUsage } from '@/types';

async function fetchPlanUsage(): Promise<PlanUsage> {
  const res = await fetch('/api/workspace/usage', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok || !data.success || !data.usage) {
    throw new Error(data.error || 'Failed to load usage.');
  }
  return data.usage;
}

/**
 * The workspace's plan usage, shared by every page that shows it (one cached copy).
 * Call refresh() after a scan or an invite. If it fails to load, usage is simply
 * not shown; the backend still enforces the limits.
 */
export function usePlanUsage() {
  const queryClient = useQueryClient();
  const workspaceId = useWorkspaceId();
  const { data } = useQuery({
    queryKey: [...queryKeys.usage, workspaceId],
    queryFn: fetchPlanUsage,
    enabled: !!workspaceId,
  });

  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.usage }),
    [queryClient]
  );

  return { usage: data ?? null, refresh };
}

/** "1 December" from "2026-12-01". */
export function formatResetDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const month = new Date(Date.UTC(y, m - 1, d)).toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' });
  return `${d} ${month}`;
}

/** Receipts left this month, or null when the plan is unlimited. */
export function receiptsLeft(usage: PlanUsage | null): number | null {
  if (!usage || usage.receiptsLimit === null) return null;
  return Math.max(0, usage.receiptsLimit - usage.receiptsUsed);
}
