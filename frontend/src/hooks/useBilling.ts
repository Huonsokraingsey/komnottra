'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryClient';
import { sendJson } from '@/lib/sendJson';
import type { Checkout, PaymentOption, PaymentRow, PlanKey } from '@/types';

async function getJson<T>(url: string, pick: (data: Record<string, unknown>) => T): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw new Error(data.error || 'Something went wrong. Please try again.');
  return pick(data);
}

/** Each paid plan and what paying for it today would cost (the plan owner's own account). */
export function usePaymentOptions(enabled = true) {
  return useQuery({
    queryKey: [...queryKeys.billing, 'options'],
    queryFn: () =>
      getJson('/api/billing/options', (d) => ({ onlinePayment: !!d.onlinePayment, options: d.options as PaymentOption[] })),
    enabled,
  });
}

/** The signed-in person's payments, newest first. */
export function usePaymentHistory(enabled = true) {
  return useQuery({
    queryKey: [...queryKeys.billing, 'payments'],
    queryFn: () => getJson('/api/billing/payments', (d) => d.payments as PaymentRow[]),
    enabled,
  });
}

/** Asks for a KHQR to pay for a plan. */
export function useStartCheckout() {
  return useMutation({
    mutationFn: async (plan: PlanKey) => (await sendJson('/api/billing/checkout', 'POST', { plan })).checkout as Checkout,
  });
}

const POLL_MS = 2500;

/**
 * Where a payment stands, re-checked every few seconds while it's waiting. When it's paid,
 * everything that depends on the plan (usage, locks, prices, history) is loaded again.
 */
export function useCheckoutStatus(checkout: Checkout | null) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: [...queryKeys.billing, 'checkout', checkout?.id],
    queryFn: async () => {
      const latest = await getJson(`/api/billing/checkout/${checkout!.id}`, (d) => d.checkout as Checkout);
      if (latest.status === 'PAID') {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.usage }),
          queryClient.invalidateQueries({ queryKey: queryKeys.session }),
          queryClient.invalidateQueries({ queryKey: [...queryKeys.billing, 'options'] }),
          queryClient.invalidateQueries({ queryKey: [...queryKeys.billing, 'payments'] }),
        ]);
      }
      return latest;
    },
    enabled: !!checkout,
    initialData: checkout ?? undefined,
    staleTime: 0,
    refetchInterval: (query) => (query.state.data?.status === 'PENDING' ? POLL_MS : false),
    refetchIntervalInBackground: true,
  });
}

/** Local development only: pretend the customer paid (or let the QR expire). */
export function useSimulatePayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, outcome }: { id: string; outcome: 'pay' | 'expire' }) =>
      sendJson(`/api/billing/checkout/${id}/simulate`, 'POST', { outcome }),
    onSuccess: (_data, { id }) => queryClient.invalidateQueries({ queryKey: [...queryKeys.billing, 'checkout', id] }),
  });
}
