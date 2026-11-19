'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Home,
  Camera,
  CheckSquare,
  FileSpreadsheet,
  Settings,
  Users,
  Archive,
  UserPlus,
  LogOut,
  ChevronDown,
  Check,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import { CameraProvider } from '@/context/CameraContext';
import { ConfirmProvider } from '@/context/ConfirmContext';
import { UIProvider, useUI } from '@/context/UIContext';
import { useReceiptList } from '@/hooks/useReceipts';
import { useAuthActions, useCurrentUser } from '@/hooks/useSession';
import type { CurrentUser } from '@/types';
import { getUserInitials } from '@/lib/userInitials';
import { QueryProvider } from '@/lib/queryClient';
import { EditReceiptModal } from '@/components/modals/EditReceiptModal';
import { LightboxModal } from '@/components/modals/LightboxModal';
import { WebcamModal } from '@/components/modals/WebcamModal';
import { OnboardingWizard } from '@/components/onboarding/OnboardingWizard';
import { BillingBanner } from '@/components/BillingBanner';
import { useDrafts } from '@/hooks/useDrafts';
import { ReceiptIcon } from '@/components/ReceiptIcon';
import pageStyles from '@/app/page.module.css';
import styles from '@/styles/dashboard.module.css';

const MAIN_NAV = [
  { href: '/home', label: 'Dashboard', mobileLabel: 'Home', icon: Home },
  { href: '/scan', label: 'Scan Receipt', mobileLabel: 'Scan', icon: Camera },
  { href: '/approvals', label: 'Approvals', mobileLabel: 'Approvals', icon: CheckSquare },
  { href: '/reports', label: 'Export', mobileLabel: 'Export', icon: FileSpreadsheet },
  { href: '/settings', label: 'Settings', mobileLabel: 'Settings', icon: Settings },
] as const;

const MORE_NAV = [
  { href: '/team', label: 'Team', icon: Users },
  { href: '/archive', label: 'Archive', icon: Archive },
] as const;

/** The user's workspaces: switch between them, or start a new one. */
function WorkspaceSwitcher({ currentUser, onDone }: { currentUser: CurrentUser; onDone: () => void }) {
  const router = useRouter();
  const { switchWorkspace } = useAuthActions();
  const [switchingId, setSwitchingId] = useState('');
  const [error, setError] = useState('');

  const pick = async (id: string) => {
    if (id === currentUser.workspaceId || switchingId) return;
    setSwitchingId(id);
    setError('');
    try {
      await switchWorkspace(id);
      onDone();
      router.push('/home');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not switch workspace.');
    } finally {
      setSwitchingId('');
    }
  };

  return (
    <div className={styles.profileSection}>
      <div className={styles.profileSectionLabel}>Workspaces</div>
      {currentUser.workspaces.map((w) => {
        const isCurrent = w.id === currentUser.workspaceId;
        return (
          <button
            key={w.id}
            type="button"
            role="menuitemradio"
            aria-checked={isCurrent}
            className={`${styles.profileItem} ${isCurrent ? styles.profileItemActive : ''}`}
            onClick={() => pick(w.id)}
            disabled={!!switchingId}
          >
            <span className={styles.workspaceItemName}>{w.name}</span>
            {w.locked && <Lock size={13} aria-label="Locked" className={styles.workspaceItemLock} />}
            {switchingId === w.id ? (
              <span className={styles.workspaceItemMeta}>Switching…</span>
            ) : (
              isCurrent && <Check size={14} aria-hidden />
            )}
          </button>
        );
      })}
      <Link href="/new-workspace" role="menuitem" className={styles.profileItem} onClick={onDone}>
        <Plus size={15} /> New workspace
      </Link>
      {error && <div className={styles.workspaceSwitchError} role="alert">{error}</div>}
    </div>
  );
}

/** Avatar button + dropdown: account info, workspaces, secondary pages, invite people (owners), sign out. */
function ProfileMenu() {
  const pathname = usePathname();
  const { currentUser } = useCurrentUser();
  const { logout: handleLogout } = useAuthActions();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close on outside click / Escape
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!currentUser) return null;
  const isOwner = currentUser.role === 'OWNER';
  const isMoreActive = MORE_NAV.some((item) => pathname === item.href);

  return (
    <div className={styles.profileMenu} ref={menuRef}>
      <button
        type="button"
        className={`${styles.profileTrigger} ${isMoreActive ? styles.profileTriggerActive : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
      >
        <span className={styles.profileAvatar}>{getUserInitials(currentUser)}</span>
        <ChevronDown size={14} className={styles.profileChevron} />
      </button>

      {open && (
        <div className={styles.profileDropdown} role="menu">
          <div className={styles.profileHeader}>
            <span className={styles.profileAvatarLg}>{getUserInitials(currentUser)}</span>
            <div className={styles.profileIdentity}>
              <span className={styles.profileName}>{currentUser.name}</span>
              <span className={styles.profileEmail}>{currentUser.email}</span>
              <span className={styles.profileRole}>
                {currentUser.role === 'OWNER' ? 'Owner' : 'Member'}
                {currentUser.workspaceName ? ` · ${currentUser.workspaceName}` : ''}
              </span>
            </div>
          </div>

          <WorkspaceSwitcher currentUser={currentUser} onDone={() => setOpen(false)} />

          <div className={styles.profileSection}>
            {MORE_NAV.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                role="menuitem"
                className={`${styles.profileItem} ${pathname === href ? styles.profileItemActive : ''}`}
                onClick={() => setOpen(false)}
              >
                <Icon size={15} /> {label}
              </Link>
            ))}
          </div>

          {isOwner && !currentUser.workspaceLocked && (
            <div className={styles.profileSection}>
              <Link
                href="/team#invite"
                role="menuitem"
                className={styles.profileItem}
                onClick={() => setOpen(false)}
              >
                <UserPlus size={15} /> Invite people
              </Link>
            </div>
          )}

          {currentUser.isAdmin && (
            <div className={styles.profileSection}>
              <Link href="/admin" role="menuitem" className={styles.profileItem} onClick={() => setOpen(false)}>
                <ShieldCheck size={15} /> Admin
              </Link>
            </div>
          )}

          <div className={styles.profileSection}>
            <button
              type="button"
              role="menuitem"
              className={`${styles.profileItem} ${styles.profileItemDanger}`}
              onClick={handleLogout}
            >
              <LogOut size={15} /> Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function DashboardShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { currentUser, isAuthLoading } = useCurrentUser();
  const receipts = useReceiptList();
  const approvalQueue = receipts.filter((r) => r.status === 'PENDING');
  const { drafts } = useDrafts(); // your scans waiting to be submitted
  const { settingsNotice, settingsNoticeTone } = useUI();

  useEffect(() => {
    if (!isAuthLoading && !currentUser) {
      router.replace('/login');
    }
  }, [isAuthLoading, currentUser, router]);

  if (isAuthLoading) {
    return (
      <div className={pageStyles.authContainer}>
        <div style={{ textAlign: 'center', color: 'var(--brand)', fontWeight: 700 }}>
          <div className={pageStyles.logoBox} style={{ margin: '0 auto 16px auto', width: '56px', height: '56px' }}>
            <ReceiptIcon size={40} />
          </div>
          <div style={{ fontFamily: 'var(--font-sans), sans-serif', fontSize: '22px', fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--ink)' }}>
            Komnottra
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-3)', marginTop: '4px' }}>
            Checking secure session...
          </div>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return null; // Will redirect to /login
  }

  // Workspace Onboarding Gate: signed in with Google, but not yet attached to a workspace
  if (!currentUser.workspaceId) {
    return <OnboardingWizard />;
  }

  const pendingCount = approvalQueue.length;
  const isActive = (href: string) => pathname === href || (href === '/home' && pathname === '/');

  return (
    <div className={styles.demoShell}>
      {/* Top Navbar */}
      <header className={styles.navbar}>
        <div className={styles.navContainer}>
          <Link href="/home" className={styles.brandLink}>
            <div className={styles.logoIcon}>
              <ReceiptIcon size={26} />
            </div>
            <div className={styles.brandText}>
              <span className={styles.brandName}>Komnottra</span>
              <span className={styles.brandSub}>
                កំណត់ត្រា{currentUser.workspaceName ? ` · ${currentUser.workspaceName}` : ''}
              </span>
            </div>
          </Link>

          <div className={styles.navRight}>
            <nav className={styles.navMenu} aria-label="Main">
              {MAIN_NAV.map(({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  className={`${styles.navItem} ${isActive(href) ? styles.navItemActive : ''}`}
                >
                  <Icon size={16} /> {label}
                  {href === '/approvals' && pendingCount > 0 && (
                    <span className={styles.badgePill}>{pendingCount}</span>
                  )}
                  {href === '/scan' && drafts.length > 0 && (
                    <span className={styles.badgePill} title={`${drafts.length} scanned, not submitted yet`}>
                      {drafts.length}
                    </span>
                  )}
                </Link>
              ))}
            </nav>
            <ProfileMenu />
          </div>
        </div>
      </header>

      {/* Locked workspace: the owner's plan covers fewer workspaces */}
      {currentUser.workspaceLocked && (
        <div className={styles.lockedBanner} role="status">
          <Lock size={16} aria-hidden />
          <span>
            <b>{currentUser.workspaceName}</b> is locked because its owner&apos;s plan includes fewer workspaces. You
            can still view and export receipts here.{' '}
            {currentUser.isPlanOwner ? (
              <Link href="/settings#plan">Choose which workspace stays active</Link>
            ) : (
              'Ask the workspace owner to upgrade.'
            )}
          </span>
        </div>
      )}

      {/* Plan owner: renewal due soon, or the plan ended unpaid */}
      <BillingBanner />

      {/* "Saved", "Submitted" and similar confirmations: a toast that goes away after 5 seconds */}
      {settingsNotice && (
        <div
          className={`${styles.toast} ${settingsNoticeTone === 'error' ? styles.toastError : ''}`}
          role={settingsNoticeTone === 'error' ? 'alert' : 'status'}
        >
          {settingsNoticeTone === 'error' ? <AlertTriangle size={16} aria-hidden /> : <CheckCircle2 size={16} aria-hidden />}{' '}
          {settingsNotice}
        </div>
      )}

      {/* Main Page Area */}
      <main className={styles.mainContent}>{children}</main>

      {/* Mobile Bottom Tabs */}
      <nav className={styles.mobileTabs} aria-label="Main">
        <Link href="/home" className={`${styles.mobileTabItem} ${isActive('/home') ? styles.mobileTabItemActive : ''}`}>
          <Home size={19} />
          <span>Home</span>
        </Link>

        <Link
          href="/approvals"
          className={`${styles.mobileTabItem} ${isActive('/approvals') ? styles.mobileTabItemActive : ''}`}
        >
          <div className={styles.tabIconWrapper}>
            <CheckSquare size={19} />
            {pendingCount > 0 && <span className={styles.mobileBadge}>{pendingCount}</span>}
          </div>
          <span>Approvals</span>
        </Link>

        <Link
          href="/scan"
          className={`${styles.mobileTabCenter} ${isActive('/scan') ? styles.mobileTabCenterActive : ''}`}
        >
          <div className={styles.mobileTabCenterIcon}>
            <Camera size={22} />
          </div>
          {drafts.length > 0 && (
            <span className={`${styles.mobileBadge} ${styles.mobileBadgeScan}`} aria-label={`${drafts.length} not submitted`}>
              {drafts.length}
            </span>
          )}
          <span>Scan</span>
        </Link>

        <Link
          href="/reports"
          className={`${styles.mobileTabItem} ${isActive('/reports') ? styles.mobileTabItemActive : ''}`}
        >
          <FileSpreadsheet size={19} />
          <span>Export</span>
        </Link>

        <Link
          href="/settings"
          className={`${styles.mobileTabItem} ${isActive('/settings') ? styles.mobileTabItemActive : ''}`}
        >
          <Settings size={19} />
          <span>Settings</span>
        </Link>
      </nav>

      {/* Global Modals */}
      <EditReceiptModal />
      <LightboxModal />
      <WebcamModal />
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <QueryProvider>
      <ConfirmProvider>
      <UIProvider>
        <CameraProvider>
          <DashboardShell>{children}</DashboardShell>
        </CameraProvider>
      </UIProvider>
      </ConfirmProvider>
    </QueryProvider>
  );
}
