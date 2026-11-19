'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowLeft, CreditCard, LayoutDashboard, Users } from 'lucide-react';
import { ConfirmProvider } from '@/context/ConfirmContext';
import { UIProvider, useUI } from '@/context/UIContext';
import { QueryProvider } from '@/lib/queryClient';
import { ReceiptIcon } from '@/components/ReceiptIcon';
import { useAdminOverview } from '@/hooks/useAdmin';
import ds from '@/styles/dashboard.module.css';
import styles from '@/styles/admin.module.css';

const TABS = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard },
  { href: '/admin/customers', label: 'Customers', icon: Users },
  { href: '/admin/payments', label: 'Payments', icon: CreditCard },
] as const;

function Toast() {
  const { settingsNotice, settingsNoticeTone } = useUI();
  if (!settingsNotice) return null;
  return (
    <div className={`${ds.toast} ${settingsNoticeTone === 'error' ? ds.toastError : ''}`} role={settingsNoticeTone === 'error' ? 'alert' : 'status'}>
      {settingsNotice}
    </div>
  );
}

function Frame({ email, children }: { email: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const { data } = useAdminOverview();
  const attention = data
    ? data.attention.review.length + data.attention.unsentEmails.filter((p) => p.emailStatus === 'failed').length
    : 0;
  const isActive = (href: string) => (href === '/admin' ? pathname === '/admin' : pathname.startsWith(href));

  return (
    <div className={ds.demoShell}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link href="/admin" className={ds.brandLink}>
            <div className={ds.logoIcon}>
              <ReceiptIcon size={26} />
            </div>
            <div className={ds.brandText}>
              <span className={ds.brandName}>Komnottra</span>
              <span className={styles.adminTag}>Admin</span>
            </div>
          </Link>
          <div className={styles.headerRight}>
            <span className={styles.signedInAs} title="Signed in as">{email}</span>
            <Link href="/home" className={styles.backLink}>
              <ArrowLeft size={15} aria-hidden /> Back to app
            </Link>
          </div>
        </div>
        <nav className={styles.tabs} aria-label="Admin">
          {TABS.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={`${styles.tab} ${isActive(href) ? styles.tabActive : ''}`}
              aria-current={isActive(href) ? 'page' : undefined}
            >
              <Icon size={15} aria-hidden /> {label}
              {href === '/admin' && attention > 0 && (
                <span className={styles.tabBadge} aria-label={`${attention} need attention`}>{attention}</span>
              )}
            </Link>
          ))}
        </nav>
      </header>
      <Toast />
      <main className={styles.main}>{children}</main>
    </div>
  );
}

export function AdminShell({ email, children }: { email: string; children: React.ReactNode }) {
  return (
    <QueryProvider>
      <ConfirmProvider>
        <UIProvider>
          <Frame email={email}>{children}</Frame>
        </UIProvider>
      </ConfirmProvider>
    </QueryProvider>
  );
}
