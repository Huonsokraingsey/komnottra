'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  CheckSquare,
  FileSpreadsheet,
  Archive as ArchiveIcon,
  Users,
  Settings,
  Camera,
  X,
  Link as LinkIcon,
  Copy,
  User,
  LogOut,
} from 'lucide-react';
import { ReceiptIcon } from '@/components/ReceiptIcon';
import { useWorkspace } from '@/context/WorkspaceContext';
import styles from '@/app/page.module.css';

export function Sidebar() {
  const pathname = usePathname();
  const {
    currentUser,
    workspaceSettings,
    approvalQueue,
    isMobileSidebarOpen,
    setIsMobileSidebarOpen,
    handleLogout,
    getUserInitials,
    t,
  } = useWorkspace();

  const isOwner = currentUser?.role === 'OWNER';

  return (
    <aside className={`${styles.sidebar} ${isMobileSidebarOpen ? styles.sidebarOpen : ''}`}>
      <div>
        {/* Brand Header */}
        <div className={styles.brandHeader}>
          <Link
            href="/home"
            style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '12px' }}
            onClick={() => setIsMobileSidebarOpen(false)}
          >
            <div className={styles.logoBox}>
              <ReceiptIcon size={28} />
            </div>
            <div>
              <div className={styles.brandName}>Komnottra</div>
              <div className={styles.brandKhmer}>កំណត់ត្រា</div>
            </div>
          </Link>
          <button
            type="button"
            className={styles.mobileDrawerCloseBtn}
            onClick={() => setIsMobileSidebarOpen(false)}
            aria-label="Close navigation"
          >
            <X size={20} />
          </button>
        </div>

        {/* Role-Specific Banner */}
        {isOwner ? (
          <div
            style={{
              margin: '10px 14px 14px 14px',
              padding: '8px 12px',
              background: 'rgba(232, 186, 90, 0.15)',
              border: '1px solid rgba(232, 186, 90, 0.3)',
              borderRadius: '12px',
              cursor: 'pointer',
            }}
            onClick={() => {
              const code = currentUser?.inviteCode || workspaceSettings.inviteCode;
              if (code) {
                navigator.clipboard.writeText(code);
                alert(`Invite Code "${code}" copied! Share with your staff so they can sign up.`);
              } else {
                alert('Invite code is being generated or synchronized.');
              }
            }}
          >
            <div style={{ fontSize: '10px', color: '#E8BA5A', fontWeight: 700, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}><LinkIcon size={12} /> Team Invite Code</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}><Copy size={11} /> Copy</span>
            </div>
            <div style={{ fontSize: '14px', fontWeight: 800, color: '#FFFFFF', letterSpacing: '0.05em', marginTop: '2px' }}>
              {currentUser?.inviteCode || workspaceSettings.inviteCode || '—'}
            </div>
          </div>
        ) : (
          <div
            style={{
              margin: '10px 14px 14px 14px',
              padding: '8px 12px',
              background: 'rgba(255, 255, 255, 0.08)',
              borderRadius: '12px',
            }}
          >
            <div style={{ fontSize: '10px', color: '#E8BA5A', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <User size={11} /> Staff Member Portal
            </div>
            <div style={{ fontSize: '12px', fontWeight: 700, color: '#FFFFFF', marginTop: '2px' }}>
              {currentUser?.department ? `${currentUser.department} Dept` : 'General Staff'}
            </div>
          </div>
        )}

        {/* Big Gold Scan CTA */}
        <Link
          href="/scan"
          className={styles.btnScanGold}
          style={{ textDecoration: 'none' }}
          onClick={() => setIsMobileSidebarOpen(false)}
        >
          <Camera size={18} />
          <span>{t.scanReceipt}</span>
        </Link>

        {/* Nav Menu */}
        <nav className={styles.navMenu}>
          <Link
            href="/home"
            className={`${styles.navMenuItem} ${pathname === '/home' ? styles.navMenuItemActive : ''}`}
            onClick={() => setIsMobileSidebarOpen(false)}
          >
            <div className={styles.navItemLeft}>
              <Home size={16} /> {t.home}
            </div>
          </Link>

          <Link
            href="/approvals"
            className={`${styles.navMenuItem} ${pathname === '/approvals' ? styles.navMenuItemActive : ''}`}
            onClick={(e) => {
              if (!isOwner) {
                e.preventDefault();
                alert('Approvals are reserved for Company Finance Leads. Your submitted receipts are currently pending review.');
                return;
              }
              setIsMobileSidebarOpen(false);
            }}
          >
            <div className={styles.navItemLeft}>
              <CheckSquare size={16} /> {t.approvals}
            </div>
            {isOwner && (
              <span className={styles.badgePillCounter}>{approvalQueue.length}</span>
            )}
          </Link>

          <Link
            href="/reports"
            className={`${styles.navMenuItem} ${pathname === '/reports' ? styles.navMenuItemActive : ''}`}
            onClick={() => setIsMobileSidebarOpen(false)}
          >
            <div className={styles.navItemLeft}>
              <FileSpreadsheet size={16} /> {t.reports}
            </div>
          </Link>

          <Link
            href="/archive"
            className={`${styles.navMenuItem} ${pathname === '/archive' ? styles.navMenuItemActive : ''}`}
            onClick={() => setIsMobileSidebarOpen(false)}
          >
            <div className={styles.navItemLeft}>
              <ArchiveIcon size={16} /> {t.archive}
            </div>
          </Link>

          <Link
            href="/team"
            className={`${styles.navMenuItem} ${pathname === '/team' ? styles.navMenuItemActive : ''}`}
            onClick={() => setIsMobileSidebarOpen(false)}
          >
            <div className={styles.navItemLeft}>
              <Users size={16} /> Team & Members
            </div>
          </Link>
        </nav>
      </div>

      {/* Sidebar Bottom Footer */}
      <div className={styles.sidebarFooter}>
        {/* Mobile Profile in Drawer */}
        <div className={styles.mobileProfileInMenu}>
          <div className={styles.mobileProfileCardInner}>
            <div className={styles.mobileProfileAvatar}>
              {getUserInitials(currentUser)}
            </div>
            <div className={styles.mobileProfileInfo}>
              <div className={styles.mobileProfileName}>
                {currentUser?.name || currentUser?.email?.split('@')[0] || 'User'}
              </div>
              <div className={styles.mobileProfileRole}>
                {isOwner ? 'Owner' : 'Staff Member'}
              </div>
              <div className={styles.mobileProfileEmail}>
                {currentUser?.email}
              </div>
            </div>
            <button
              type="button"
              className={styles.mobileProfileLogoutBtn}
              onClick={handleLogout}
              title="Sign Out"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>

        <Link
          href="/settings"
          className={`${styles.settingsLink} ${pathname === '/settings' ? styles.settingsLinkActive : ''}`}
          onClick={(e) => {
            if (!isOwner) {
              e.preventDefault();
              alert('Workspace policies & settings can only be edited by Company Owners.');
              return;
            }
            setIsMobileSidebarOpen(false);
          }}
        >
          <Settings size={16} /> {t.settings}
        </Link>
      </div>
    </aside>
  );
}

export default Sidebar;

