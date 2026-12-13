'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryClient';
import { useWorkspaceId } from '@/hooks/useSession';
import type { WorkspaceSettings } from '@/types';

// Only shown until the workspace loads; the real starting lists are in backend/app/core/workspace_defaults.py.
const DEFAULT_CATEGORIES = ['Meals', 'Transport', 'Office supplies', 'Utilities'];
const DEFAULT_DEPARTMENTS = ['Administration', 'Sales', 'Operations'];

/** Shown until the real settings load. */
export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = {
  name: 'Workspace',
  baseCurrency: 'KHR',
  exchangeRate: 4000,
  rateMode: 'NBC_AUTO',
  flagMissingTin: true,
  columns: [],
  expenseCodes: DEFAULT_CATEGORIES,
  departments: DEFAULT_DEPARTMENTS,
};

async function fetchWorkspaceSettings(): Promise<WorkspaceSettings> {
  const res = await fetch('/api/workspace', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok || !data.success || !data.workspace) {
    throw new Error(data.error || 'Failed to load workspace settings.');
  }
  const w = data.workspace;
  const codes = Array.isArray(w.expenseCodes) && w.expenseCodes.length > 0 ? w.expenseCodes : DEFAULT_CATEGORIES;
  const depts = Array.isArray(w.departments) && w.departments.length > 0 ? w.departments : DEFAULT_DEPARTMENTS;
  return {
    id: w.id,
    name: w.name,
    baseCurrency: w.baseCurrency || 'KHR',
    exchangeRate: w.exchangeRate || 4000,
    rateMode: w.rateMode === 'MANUAL' ? 'MANUAL' : 'NBC_AUTO',
    nbcRate: w.nbcRate ?? null,
    flagMissingTin: w.flagMissingTin ?? true,
    companyTin: w.companyTin || '',
    vatRefundBasis: w.vatRefundBasis === 'EXPORTER' || w.vatRefundBasis === 'QIP' ? w.vatRefundBasis : null,
    companyAddress: w.companyAddress || '',
    nameKm: w.nameKm || '',
    columns: w.columns || [],
    expenseCodes: codes,
    departments: depts,
  };
}

/** Workspace settings (currency, rate, categories, departments, company details). */
export function useWorkspaceSettings() {
  const workspaceId = useWorkspaceId();
  return useQuery({
    queryKey: [...queryKeys.workspace, workspaceId],
    queryFn: fetchWorkspaceSettings,
    enabled: !!workspaceId,
  });
}

/**
 * Saves some or all settings (owners only; enforced by the backend). The screen updates
 * straight away and goes back to the saved values if the server refuses.
 */
export function useUpdateWorkspace() {
  const queryClient = useQueryClient();
  const workspaceId = useWorkspaceId();
  const key = [...queryKeys.workspace, workspaceId];

  return useMutation({
    mutationFn: async (changes: Partial<WorkspaceSettings>) => {
      const res = await fetch('/api/workspace', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(changes),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to save settings.');
      return data;
    },
    onMutate: async (changes) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<WorkspaceSettings>(key);
      if (previous) queryClient.setQueryData<WorkspaceSettings>(key, { ...previous, ...changes });
      return { previous };
    },
    onError: (_err, _changes, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

/** Settings plus the two values most pages need: the rate and whether the books are in USD. */
export function useWorkspaceInfo() {
  const { data } = useWorkspaceSettings();
  const workspaceSettings = data ?? DEFAULT_WORKSPACE_SETTINGS;
  const exchangeRate =
    workspaceSettings.exchangeRate && workspaceSettings.exchangeRate >= 1 ? workspaceSettings.exchangeRate : 4000;
  return { workspaceSettings, exchangeRate, isBaseUsd: workspaceSettings.baseCurrency === 'USD' };
}
