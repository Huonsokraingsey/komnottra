'use client';

import { useQuery } from '@tanstack/react-query';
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
