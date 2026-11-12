import type { CurrentUser } from '@/types';

/** "Seyhaboth Sok" -> "SS"; falls back to the email's first two letters. */
export function getUserInitials(user?: CurrentUser | null): string {
  if (user?.name) {
    const parts = user.name.trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    return parts[0].slice(0, 2).toUpperCase();
  }
  if (user?.email) return user.email.slice(0, 2).toUpperCase();
  return 'U';
}
