'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';

/**
 * One shared cache for data loaded from /api (receipts, members, settings, usage).
 * Data counts as fresh for 30 seconds; after that it's re-fetched in the background
 * when a page needs it or when the user comes back to the tab.
 */
export function QueryProvider({ children }: { children: ReactNode }) {
  // Created once per browser session (not on every render).
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: true,
            retry: 1,
          },
        },
      })
  );

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

/**
 * Cache keys, in one place so pages and actions refer to the same data.
 * Workspace data is stored under [key, workspaceId], so another company's data
 * can never show after leaving or joining a workspace. Refreshing by the short
 * key (e.g. ['receipts']) refreshes it for whichever workspace is loaded.
 */
export const queryKeys = {
  usage: ['usage'] as const,
  members: ['members'] as const,
  receipts: ['receipts'] as const,
  drafts: ['drafts'] as const, // your scans not submitted yet (private to you)
  tray: ['tray'] as const, // your photos not read yet (private to you)
  workspace: ['workspace'] as const,
  session: ['session'] as const,
  billing: ['billing'] as const, // payment options and history: the signed-in person's own account
  camdx: ['camdx'] as const, // GDT e-invoices, fair-price check, credit passport (owners only)
};
