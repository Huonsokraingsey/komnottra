'use client';

import { useCallback, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Archive,
  Camera,
  CheckSquare,
  ChevronsUpDown,
  FileSpreadsheet,
  Home,
  Lock,
  LogOut,
  ReceiptText,
  Settings,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuthActions } from '@/hooks/useSession';
import { getUserInitials } from '@/lib/userInitials';
import { ReceiptIcon } from '@/components/ReceiptIcon';
import type { CurrentUser } from '@/types';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';
import { useDismiss } from './useDismiss';
import menu from '@/styles/dashboard.module.css';
import styles from './AppShell.module.css';

/** The pages, in sidebar order. `title` is what the top bar shows. */
export const PAGES = [
  { href: '/home', label: 'Dashboard', icon: Home, group: 'main' },
  { href: '/scan', label: 'Scan receipt', icon: Camera, group: 'main' },
  { href: '/approvals', label: 'Approvals', icon: CheckSquare, group: 'main' },
  { href: '/reports', label: 'Export', icon: FileSpreadsheet, group: 'main' },
  { href: '/vat', label: 'VAT refund', icon: ReceiptText, group: 'main', ownerOnly: true },
  { href: '/archive', label: 'Archive', icon: Archive, group: 'workspace' },
  { href: '/team', label: 'Team', icon: Users, group: 'workspace' },
  { href: '/settings', label: 'Settings', icon: Settings, group: 'workspace' },
] as const;

export const isActivePath = (pathname: string, href: string) =>
  pathname === href || (href === '/home' && pathname === '/');

interface Props {
  currentUser: CurrentUser;
  pendingCount: number;
  draftCount: number;
}

/** Desktop sidebar: workspace switcher, the pages with their counts, and your account. */
export function AppSidebar({ currentUser, pendingCount, draftCount }: Props) {
  const pathname = usePathname();
  const { logout } = useAuthActions();
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const closeWorkspace = useCallback(() => setWorkspaceOpen(false), []);
  const closeAccount = useCallback(() => setAccountOpen(false), []);
  useDismiss(workspaceRef, workspaceOpen, closeWorkspace);
  useDismiss(accountRef, accountOpen, closeAccount);

  const isOwner = currentUser.role === 'OWNER';
  const count = (href: string) => (href === '/approvals' ? pendingCount : href === '/scan' ? draftCount : 0);
  const countTitle = (href: string) =>
    href === '/scan' ? `${draftCount} scanned, not submitted yet` : `${pendingCount} waiting for approval`;

  const navLink = ({ href, label, icon: Icon }: (typeof PAGES)[number]) => {
    const active = isActivePath(pathname, href);
    const n = count(href);
    return (
      <Link
        key={href}
        href={href}
        className={`${styles.navLink} ${active ? styles.navLinkActive : ''}`}
        aria-current={active ? 'page' : undefined}
      >
        <Icon size={17} aria-hidden />
        <span className={styles.navLabel}>{label}</span>
        {n > 0 && (
          <span className={styles.navCount} title={countTitle(href)}>
            {n}
          </span>
        )}
      </Link>
    );
  };

  return (
    <aside className={styles.sidebar} aria-label="Sidebar">
      {/* Workspace */}
      <div className={styles.workspace} ref={workspaceRef}>
        <button
          type="button"
          className={styles.workspaceButton}
          onClick={() => setWorkspaceOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={workspaceOpen}
        >
          <span className={styles.logo}>
            <ReceiptIcon size={22} />
          </span>
          <span className={styles.workspaceText}>
            <span className={styles.workspaceName}>{currentUser.workspaceName || 'Komnottra'}</span>
            <span className={styles.workspaceSub}>
              Komnottra · កំណត់ត្រា
            </span>
          </span>
          {currentUser.workspaceLocked && <Lock size={13} aria-label="Locked" />}
          <ChevronsUpDown size={15} className={styles.chevrons} aria-hidden />
        </button>
        {workspaceOpen && (
          <div className={`${menu.profileDropdown} ${styles.menuBelow}`} role="menu">
            <WorkspaceSwitcher currentUser={currentUser} onDone={closeWorkspace} />
          </div>
        )}
      </div>

      {/* Pages */}
      <nav className={styles.nav} aria-label="Main">
        {PAGES.filter((p) => p.group === 'main' && (isOwner || !('ownerOnly' in p))).map(navLink)}
        <div className={styles.navGroupLabel}>Workspace</div>
        {PAGES.filter((p) => p.group === 'workspace').map(navLink)}
        {currentUser.isAdmin && (
          <Link href="/admin" className={styles.navLink}>
            <ShieldCheck size={17} aria-hidden />
            <span className={styles.navLabel}>Admin</span>
          </Link>
        )}
      </nav>

      {/* Account */}
      <div className={styles.account} ref={accountRef}>
        {accountOpen && (
          <div className={`${menu.profileDropdown} ${styles.menuAbove}`} role="menu">
            <div className={menu.profileHeader}>
              <span className={menu.profileAvatarLg}>{getUserInitials(currentUser)}</span>
              <div className={menu.profileIdentity}>
                <span className={menu.profileName}>{currentUser.name}</span>
                <span className={menu.profileEmail}>{currentUser.email}</span>
                <span className={menu.profileRole}>{isOwner ? 'Owner' : 'Member'}</span>
              </div>
            </div>
            {isOwner && !currentUser.workspaceLocked && (
              <div className={menu.profileSection}>
                <Link href="/team#invite" role="menuitem" className={menu.profileItem} onClick={closeAccount}>
                  <UserPlus size={15} /> Invite people
                </Link>
              </div>
            )}
            <div className={menu.profileSection}>
              <button
                type="button"
                role="menuitem"
                className={`${menu.profileItem} ${menu.profileItemDanger}`}
                onClick={logout}
              >
                <LogOut size={15} /> Sign out
              </button>
            </div>
          </div>
        )}
        <button
          type="button"
          className={styles.accountButton}
          onClick={() => setAccountOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={accountOpen}
          aria-label="Account menu"
        >
          <span className={styles.avatar}>{getUserInitials(currentUser)}</span>
          <span className={styles.accountText}>
            <span className={styles.accountName}>{currentUser.name}</span>
            <span className={styles.accountEmail}>{currentUser.email}</span>
          </span>
          <ChevronsUpDown size={15} className={styles.chevrons} aria-hidden />
        </button>
      </div>
    </aside>
  );
}

/** The bar above each page: its name, and Scan receipt on the right (except on Scan itself). */
export function AppTopBar() {
  const pathname = usePathname();
  const page = PAGES.find((p) => isActivePath(pathname, p.href));
  return (
    <div className={styles.topBar}>
      <h1 className={styles.topTitle}>{page?.label ?? 'Komnottra'}</h1>
      {pathname !== '/scan' && (
        <Link href="/scan" className={styles.topAction}>
          <Camera size={15} aria-hidden /> Scan receipt
        </Link>
      )}
    </div>
  );
}
