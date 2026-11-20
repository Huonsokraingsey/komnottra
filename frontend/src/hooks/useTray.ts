'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryClient';
import { sendJson } from '@/lib/sendJson';
import { useWorkspaceId } from '@/hooks/useSession';
import type { DraftReceipt, TrayStack } from '@/types';

/** Pages one receipt can have (the backend refuses more). */
export const MAX_PAGES = 3;

async function fetchTray(): Promise<TrayStack[]> {
  const res = await fetch('/api/tray', { cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw new Error(data.error || 'Failed to load your photos.');
  return data.stacks as TrayStack[];
}

/**
 * Your photos on the Scan page that haven't been read yet, in this workspace. Saved on the
 * server, so they're still here after leaving the page or on another device. Only you see
 * them. Each stack is one receipt (its pages); most are a single photo.
 */
export function useTray() {
  const workspaceId = useWorkspaceId();
  const query = useQuery({ queryKey: [...queryKeys.tray, workspaceId], queryFn: fetchTray, enabled: !!workspaceId });
  return { stacks: query.data ?? [], isLoading: query.isPending && !!workspaceId };
}

/** What a failed upload or read said, so the Scan page can stop a batch and explain why. */
export interface TrayError {
  status: number;
  error: string;
  limitReached?: boolean;
  retryAfter?: number;
}

type Result<T> = { ok: true; value: T } | { ok: false; problem: TrayError };

type Reply = Record<string, unknown>;

async function call<T>(url: string, init: RequestInit, pick: (data: Reply) => T): Promise<Result<T>> {
  try {
    const res = await fetch(url, init);
    const data: Reply = await res.json().catch(() => ({}));
    if (res.ok && data.success) return { ok: true, value: pick(data) };
    return {
      ok: false,
      problem: {
        status: res.status,
        error: typeof data.error === 'string' && data.error ? data.error : 'Something went wrong.',
        limitReached: !!data.limitReached,
        retryAfter: typeof data.retryAfter === 'number' ? data.retryAfter : undefined,
      },
    };
  } catch {
    return { ok: false, problem: { status: 0, error: 'No connection' } };
  }
}

/** Changing the tray. Changes show straight away and are saved in the background. */
export function useTrayActions() {
  const queryClient = useQueryClient();
  const workspaceId = useWorkspaceId();
  const key = [...queryKeys.tray, workspaceId];
  const setStacks = (fn: (prev: TrayStack[]) => TrayStack[]) =>
    queryClient.setQueryData<TrayStack[]>(key, (prev) => fn(prev ?? []));
  const reload = () => queryClient.invalidateQueries({ queryKey: queryKeys.tray });

  /** Puts one photo in the tray (nothing is read or counted). */
  const upload = async (file: File): Promise<Result<TrayStack>> => {
    const body = new FormData();
    body.append('file', file);
    const result = await call('/api/tray', { method: 'POST', body }, (d) => d.stack as TrayStack);
    if (result.ok) setStacks((prev) => [...prev.filter((s) => s.id !== result.value.id), result.value]);
    return result;
  };

  /** Reads a stack into a draft. On success the stack leaves the tray. */
  const read = async (stackId: string): Promise<Result<DraftReceipt>> => {
    const result = await call(`/api/tray/stacks/${stackId}/read`, { method: 'POST' }, (d) => d.draft as DraftReceipt);
    if (result.ok) setStacks((prev) => prev.filter((s) => s.id !== stackId));
    return result;
  };

  /** Puts stacks together: the first keeps its place, the others' pages go after its pages. */
  const combine = useMutation({
    mutationFn: (stackIds: string[]) => sendJson('/api/tray/combine', 'POST', { stackIds }),
    onMutate: (stackIds) =>
      setStacks((prev) => {
        const [target, ...others] = stackIds;
        const moving = others.flatMap((id) => prev.find((s) => s.id === id)?.photos ?? []);
        return prev
          .filter((s) => !others.includes(s.id))
          .map((s) => (s.id === target ? { ...s, photos: [...s.photos, ...moving] } : s));
      }),
    onSettled: () => reload(),
  });

  /** Sets the page order of a stack. */
  const reorder = useMutation({
    mutationFn: ({ stackId, photoIds }: { stackId: string; photoIds: string[] }) =>
      sendJson(`/api/tray/stacks/${stackId}/order`, 'POST', { photoIds }),
    onMutate: ({ stackId, photoIds }) =>
      setStacks((prev) =>
        prev.map((s) =>
          s.id === stackId
            ? { ...s, photos: photoIds.map((id) => s.photos.find((p) => p.id === id)!).filter(Boolean) }
            : s
        )
      ),
    onSettled: () => reload(),
  });

  /** Takes a page out of its stack, back into the tray on its own (not deleted). */
  const split = useMutation({
    mutationFn: (photoId: string) => sendJson(`/api/tray/photos/${photoId}/split`, 'POST'),
    onMutate: (photoId) =>
      setStacks((prev) => {
        const from = prev.findIndex((s) => s.photos.some((p) => p.id === photoId));
        if (from < 0) return prev;
        const photo = prev[from].photos.find((p) => p.id === photoId)!;
        const rest = prev.map((s) => ({ ...s, photos: s.photos.filter((p) => p.id !== photoId) }));
        // Shown right after the stack it came from until the server's order arrives.
        return [...rest.slice(0, from + 1), { id: `split-${photoId}`, photos: [photo] }, ...rest.slice(from + 1)];
      }),
    onSuccess: (data) => data.stacks && setStacks(() => data.stacks as TrayStack[]),
    onError: () => reload(),
  });

  /** Removes a photo from the tray and deletes it. */
  const remove = useMutation({
    mutationFn: (photoId: string) => sendJson(`/api/tray/photos/${photoId}`, 'DELETE'),
    onMutate: (photoId) =>
      setStacks((prev) =>
        prev
          .map((s) => ({ ...s, photos: s.photos.filter((p) => p.id !== photoId) }))
          .filter((s) => s.photos.length > 0)
      ),
    onSettled: () => reload(),
  });

  return { upload, read, combine, reorder, split, remove, reload };
}
