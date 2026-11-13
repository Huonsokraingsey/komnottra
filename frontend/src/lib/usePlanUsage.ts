'use client';

import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
 * The workspace owner's plan and this month's usage, shared by every page that shows it (one cached copy).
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

async function postJson(url: string, method: 'POST' | 'DELETE', body: unknown) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

/**
 * When the plan covers fewer workspaces than the owner has: keep these active, lock the rest.
 * Locks change which workspaces can be used, so the session (switcher, banner) refreshes too.
 */
export function useChooseActiveWorkspaces() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (workspaceIds: string[]) => postJson('/api/workspace/active', 'POST', { workspaceIds }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.usage });
      await queryClient.invalidateQueries({ queryKey: queryKeys.session });
    },
  });
}

/** Deletes the current workspace (plan owner only). The app then moves to another workspace, or setup. */
export function useDeleteWorkspace() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (confirmName: string) => postJson('/api/workspace', 'DELETE', { confirmName }),
    onSuccess: async () => {
      await queryClient.invalidateQueries();
    },
  });
}

/** Leaves the current workspace. The app then moves to the user's next workspace, or setup. */
export function useLeaveWorkspace() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => postJson('/api/workspace/leave', 'POST', {}),
    onSuccess: async () => {
      await queryClient.invalidateQueries();
    },
  });
}
