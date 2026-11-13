'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { queryKeys } from '@/lib/queryClient';
import type { CurrentUser } from '@/types';

async function fetchSession(): Promise<CurrentUser | null> {
  const res = await fetch('/api/auth/me', { cache: 'no-store' });
  const data = await res.json();
  return data.authenticated && data.user ? (data.user as CurrentUser) : null;
}

/**
 * The signed-in user (null when signed out). The backend reads it from the database,
 * so when it's re-checked on tab focus, a removal or role change shows up right away.
 */
export function useSession() {
  return useQuery({ queryKey: queryKeys.session, queryFn: fetchSession });
}

/** The signed-in user's workspace id; data hooks use it so each company has its own cache. */
export function useWorkspaceId(): string | null {
  const { data } = useSession();
  return data?.workspaceId || null;
}

/**
 * True when the workspace being worked in is locked (its owner's plan covers fewer
 * workspaces): receipts can be viewed and exported, but nothing new added or changed.
 */
export function useWorkspaceLocked(): boolean {
  const { data } = useSession();
  return !!data?.workspaceLocked;
}

/** The signed-in user, plus whether the first check is still running. */
export function useCurrentUser() {
  const query = useSession();
  return { currentUser: query.data ?? null, isAuthLoading: query.isPending };
}

/** Re-check the session (after creating or joining a workspace), switch workspace, sign out. */
export function useAuthActions() {
  const queryClient = useQueryClient();
  const router = useRouter();

  const refreshSession = async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.session });
  };

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    queryClient.clear(); // forget everything cached for this account
    router.push('/login');
  };

  /** Work in another workspace. Data is cached per workspace, so its own data loads in. */
  const switchWorkspace = async (workspaceId: string) => {
    const res = await fetch('/api/workspace/switch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspaceId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.error || 'Could not switch workspace.');
    await queryClient.invalidateQueries({ queryKey: queryKeys.session });
    await queryClient.invalidateQueries({ queryKey: queryKeys.usage });
  };

  return { refreshSession, logout, switchWorkspace };
}
