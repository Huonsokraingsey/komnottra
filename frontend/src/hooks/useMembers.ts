'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryClient';
import { useWorkspaceId } from '@/hooks/useSession';
import type { PendingInvite, WorkspaceMember } from '@/types';

interface MembersData {
  members: WorkspaceMember[];
  invites: PendingInvite[];
}

async function fetchMembers(): Promise<MembersData> {
  const res = await fetch('/api/workspace/members', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok || !data.success) throw new Error(data.error || 'Failed to load the team.');
  return { members: data.members || [], invites: data.invites || [] };
}

/** Workspace members, plus pending invites (owners only). Refreshes on tab focus. */
export function useMembers() {
  const workspaceId = useWorkspaceId();
  const query = useQuery({
    queryKey: [...queryKeys.members, workspaceId],
    queryFn: fetchMembers,
    enabled: !!workspaceId,
  });
  return {
    members: query.data?.members ?? [],
    pendingInvites: query.data?.invites ?? [],
    isLoading: query.isLoading,
    isRefreshing: query.isFetching,
    error: query.error,
  };
}

/**
 * Re-fetches the team and the seat count. Call after inviting, resending or
 * cancelling an invite, since those change both.
 */
export function useRefreshTeam() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.members }),
      queryClient.invalidateQueries({ queryKey: queryKeys.usage }),
    ]);
}

/** Removes someone from the workspace (owners only; enforced by the backend). */
export function useRemoveMember() {
  const refreshTeam = useRefreshTeam();
  return useMutation({
    mutationFn: async (memberId: string) => {
      const res = await fetch('/api/workspace/members', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to remove member.');
      return data;
    },
    onSuccess: () => refreshTeam(),
  });
}
