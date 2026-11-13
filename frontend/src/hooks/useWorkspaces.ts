'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { sendJson } from '@/lib/sendJson';

/**
 * Leaving or deleting the current workspace. Afterwards everything is reloaded: the app
 * moves to the user's next workspace, or to setup if they have none left.
 */
function useAfterWorkspaceGone() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries();
}

/** Leaves the current workspace (everyone except its plan owner). */
export function useLeaveWorkspace() {
  const reload = useAfterWorkspaceGone();
  return useMutation({
    mutationFn: () => sendJson('/api/workspace/leave', 'POST'),
    onSuccess: () => reload(),
  });
}

/** Deletes the current workspace with its receipts (plan owner only, name typed to confirm). */
export function useDeleteWorkspace() {
  const reload = useAfterWorkspaceGone();
  return useMutation({
    mutationFn: (confirmName: string) => sendJson('/api/workspace', 'DELETE', { confirmName }),
    onSuccess: () => reload(),
  });
}
