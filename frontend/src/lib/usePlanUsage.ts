'use client';

import { useCallback, useEffect, useState } from 'react';
import type { PlanUsage } from '@/types';

/** Loads the workspace's plan usage. Call refresh() after a scan or an invite. */
export function usePlanUsage() {
  const [usage, setUsage] = useState<PlanUsage | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/workspace/usage', { cache: 'no-store' });
      const data = await res.json();
      if (data.success && data.usage) setUsage(data.usage);
    } catch {
      // Usage is informational; the backend still enforces the limits.
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { usage, refresh };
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
