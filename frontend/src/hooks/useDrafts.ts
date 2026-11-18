'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryClient';
import { sendJson } from '@/lib/sendJson';
import { useWorkspaceId } from '@/hooks/useSession';
import type { DraftReceipt } from '@/types';

async function fetchDrafts(): Promise<DraftReceipt[]> {
  const res = await fetch('/api/receipts/drafts', { cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw new Error(data.error || 'Failed to load your scans.');
  return data.drafts as DraftReceipt[];
}

/**
 * Your scanned receipts that aren't submitted yet, in this workspace. They're saved on the
 * server as soon as they're scanned, so they survive leaving the page, refreshing or
 * switching device. Only you see them until you submit.
 */
export function useDrafts() {
  const workspaceId = useWorkspaceId();
  const key = [...queryKeys.drafts, workspaceId];
  const query = useQuery({ queryKey: key, queryFn: fetchDrafts, enabled: !!workspaceId });
  return { drafts: query.data ?? [], isLoading: query.isPending && !!workspaceId, key };
}

/** Changing drafts. Edits show straight away and are saved in the background. */
export function useDraftActions() {
  const queryClient = useQueryClient();
  const workspaceId = useWorkspaceId();
  const key = [...queryKeys.drafts, workspaceId];
  const setDrafts = (fn: (prev: DraftReceipt[]) => DraftReceipt[]) =>
    queryClient.setQueryData<DraftReceipt[]>(key, (prev) => fn(prev ?? []));
  const reload = () => queryClient.invalidateQueries({ queryKey: queryKeys.drafts });

  /** A fresh scan, as the backend saved it. */
  const added = (draft: DraftReceipt) => setDrafts((prev) => [...prev.filter((d) => d.id !== draft.id), draft]);

  const update = useMutation({
    mutationFn: (draft: DraftReceipt) => sendJson(`/api/receipts/drafts/${draft.id}`, 'PATCH', draft),
    onMutate: (draft) => setDrafts((prev) => prev.map((d) => (d.id === draft.id ? draft : d))),
    onSuccess: (data) => data.draft && setDrafts((prev) => prev.map((d) => (d.id === data.draft.id ? data.draft : d))),
    onError: () => reload(),
  });

  const discard = useMutation({
    mutationFn: (ids: string[]) => sendJson('/api/receipts/drafts/discard', 'POST', { ids }),
    onMutate: (ids) => setDrafts((prev) => prev.filter((d) => !ids.includes(d.id))),
    onSettled: () => reload(),
  });

  const submit = useMutation({
    mutationFn: async (ids: string[]) => (await sendJson('/api/receipts/drafts/submit', 'POST', { ids })).count as number,
    onSuccess: async () => {
      setDrafts(() => []);
      await Promise.all([reload(), queryClient.invalidateQueries({ queryKey: queryKeys.receipts })]);
    },
  });

  return { added, update, discard, submit };
}
