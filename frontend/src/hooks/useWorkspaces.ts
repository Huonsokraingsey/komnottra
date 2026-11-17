'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryClient';
import { sendJson } from '@/lib/sendJson';
import { useWorkspaceId } from '@/hooks/useSession';

/**
 * After leaving or deleting the current workspace, only the session is re-checked: the app
 * moves to the user's next workspace, whose data loads under its own key, or to setup if they
 * have none left. The gone workspace's data is never re-fetched (the backend would answer 400,
 * or with the next workspace's data under this one's key); it's dropped once nothing shows it.
 */
function useAfterWorkspaceGone() {
  const queryClient = useQueryClient();
  const goneId = useWorkspaceId();
  return async () => {
    const isGone = ({ queryKey }: { queryKey: readonly unknown[] }) => queryKey.length > 1 && queryKey[1] === goneId;
    await queryClient.cancelQueries({ predicate: isGone });
    await queryClient.invalidateQueries({ queryKey: queryKeys.session });
    queryClient.removeQueries({ predicate: isGone, type: 'inactive' });
  };
}

/** Leaves the current workspace (everyone except its plan owner). */
export function useLeaveWorkspace() {
  const afterGone = useAfterWorkspaceGone();
  return useMutation({
    mutationFn: () => sendJson('/api/workspace/leave', 'POST'),
    onSuccess: () => afterGone(),
  });
}

/** Deletes the current workspace with its receipts (plan owner only, name typed to confirm). */
export function useDeleteWorkspace() {
  const afterGone = useAfterWorkspaceGone();
  return useMutation({
    mutationFn: (confirmName: string) => sendJson('/api/workspace', 'DELETE', { confirmName }),
    onSuccess: () => afterGone(),
  });
}
