'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  CheckSquare,
  Camera,
  FileSpreadsheet,
  Menu,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import styles from '@/app/page.module.css';

export function MobileNav() {
  const pathname = usePathname();
  const {
    currentUser,
    approvalQueue,
    isMobileSidebarOpen,
    setIsMobileSidebarOpen,
    t,
  } = useWorkspace();

  const isOwner = currentUser?.role === 'OWNER';

  return (
    <nav className={styles.mobileBottomNav} aria-label="Mobile Navigation">
      <Link
        href="/home"
        className={`${styles.mobileNavItem} ${pathname === '/home' ? styles.mobileNavItemActive : ''}`}
      >
        <Home size={20} />
        <span>{t.home}</span>
      </Link>

      <Link
        href="/approvals"
        className={`${styles.mobileNavItem} ${pathname === '/approvals' ? styles.mobileNavItemActive : ''}`}
        onClick={(e) => {
          if (!isOwner) {
            e.preventDefault();
            alert('Approvals are reserved for Company Finance Leads. Your submitted receipts are currently pending review.');
          }
        }}
      >
        <div style={{ position: 'relative' }}>
          <CheckSquare size={20} />
          {approvalQueue.length > 0 && isOwner && (
            <span className={styles.mobileBadgeDot}>{approvalQueue.length}</span>
          )}
        </div>
        <span>{t.approvals}</span>
      </Link>

      {/* Floating Quick Scan Action Button */}
      <Link
        href="/scan"
        className={styles.mobileFloatingScanBtn}
        aria-label="Scan Receipt"
      >
        <Camera size={24} />
      </Link>

      <Link
        href="/reports"
        className={`${styles.mobileNavItem} ${pathname === '/reports' ? styles.mobileNavItemActive : ''}`}
      >
        <FileSpreadsheet size={20} />
        <span>{t.reports}</span>
      </Link>

      <button
        type="button"
        className={`${styles.mobileNavItem} ${isMobileSidebarOpen ? styles.mobileNavItemActive : ''}`}
        onClick={() => setIsMobileSidebarOpen(true)}
      >
        <Menu size={20} />
        <span>Menu</span>
      </button>
    </nav>
  );
}

export default MobileNav;

