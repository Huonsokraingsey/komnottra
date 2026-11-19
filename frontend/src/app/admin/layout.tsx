import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { fetchBackend } from '@/lib/bff-client';
import { AdminShell } from '@/components/admin/AdminShell';

export const metadata: Metadata = {
  title: 'Admin · Komnottra',
  robots: { index: false, follow: false },
};

/**
 * Komnottra staff only (ADMIN_EMAILS). Everyone else, signed in or not, gets the normal
 * 404 page, so the admin area doesn't appear to exist. The backend checks every request
 * again, so this is only about what the page shows.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  let user: { name?: string; email?: string; isAdmin?: boolean } | null = null;
  try {
    const res = await fetchBackend('/api/auth/me', { method: 'GET' });
    if (res.ok) user = (await res.json())?.user ?? null;
  } catch {
    user = null;
  }
  if (!user?.isAdmin) notFound();

  return <AdminShell email={user.email ?? ''}>{children}</AdminShell>;
}
