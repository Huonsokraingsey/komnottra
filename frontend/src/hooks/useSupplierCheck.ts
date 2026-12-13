'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryClient';
import { sendJson } from '@/lib/sendJson';
import type { SupplierCheck } from '@/types';

/** Checks a receipt's (or draft's) supplier again through CamDX, then refreshes the lists. */
export function useRecheckSupplier() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (receiptId: string) =>
      (await sendJson(`/api/receipts/${receiptId}/verify`, 'POST')).supplierCheck as SupplierCheck,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.receipts }),
        queryClient.invalidateQueries({ queryKey: queryKeys.drafts }),
      ]),
  });
}
