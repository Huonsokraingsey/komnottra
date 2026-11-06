'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { WorkspaceProvider, useWorkspace } from '@/context/WorkspaceContext';
import { Sidebar } from '@/components/navigation/Sidebar';
import { Header } from '@/components/navigation/Header';
import { MobileNav } from '@/components/navigation/MobileNav';
import { EditReceiptModal } from '@/components/modals/EditReceiptModal';
import { LightboxModal } from '@/components/modals/LightboxModal';
import { WebcamModal } from '@/components/modals/WebcamModal';
import { OnboardingWizard } from '@/components/onboarding/OnboardingWizard';
import { ReceiptIcon } from '@/components/ReceiptIcon';
import styles from '@/app/page.module.css';

function DashboardShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const {
    currentUser,
    isAuthLoading,
    settingsNotice,
    isMobileSidebarOpen,
    setIsMobileSidebarOpen,
  } = useWorkspace();

  useEffect(() => {
    if (!isAuthLoading && !currentUser) {
      router.replace('/login');
    }
  }, [isAuthLoading, currentUser, router]);

  if (isAuthLoading) {
    return (
      <div className={styles.authContainer}>
        <div style={{ textAlign: 'center', color: '#7A222B', fontWeight: 700 }}>
          <div className={styles.logoBox} style={{ margin: '0 auto 16px auto', width: '56px', height: '56px' }}>
            <ReceiptIcon size={40} />
          </div>
          <div style={{ fontFamily: 'var(--font-sans), sans-serif', fontSize: '22px', fontWeight: 800, letterSpacing: '-0.02em', color: '#1F1916' }}>
            Komnottra
          </div>
          <div style={{ fontSize: '12px', color: '#8C8075', marginTop: '4px' }}>
            Checking secure session...
          </div>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return null; // Will redirect to /login
  }

  // Workspace Onboarding Gate: User is authenticated with Google, but not yet attached to a workspace
  if (!currentUser.workspaceId) {
    return <OnboardingWizard />;
  }

  return (
    <div className={styles.appContainer}>
      <div className={styles.desktopShell}>
        <Sidebar />

        <main className={styles.mainViewport}>
          <Header />

          {/* Real-Time User Feedback Banner */}
          {settingsNotice && (
            <div className={styles.settingsAlertNotice}>
              {settingsNotice}
            </div>
          )}

          {children}
        </main>

        <MobileNav />

        {/* Global Modals */}
        <EditReceiptModal />
        <LightboxModal />
        <WebcamModal />

        {/* Backdrop Overlay for Mobile Drawer */}
        {isMobileSidebarOpen && (
          <div
            className={styles.sidebarBackdrop}
            onClick={() => setIsMobileSidebarOpen(false)}
            aria-label="Close sidebar backdrop"
          />
        )}
      </div>
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <WorkspaceProvider>
      <DashboardShell>{children}</DashboardShell>
    </WorkspaceProvider>
  );
}

