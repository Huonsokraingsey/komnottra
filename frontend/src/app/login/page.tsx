'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle } from 'lucide-react';
import { ReceiptIcon } from '@/components/ReceiptIcon';
import styles from '@/app/page.module.css';

const LOGIN_ERRORS: Record<string, string> = {
  google_not_configured:
    'Google sign-in is not set up yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to the server .env.',
  google_cancelled: 'Google sign-in was cancelled. Please try again.',
  google_state_mismatch: 'Your sign-in session expired. Please try again.',
  google_email_unverified: 'Your Google account email is not verified.',
  google_failed: 'Could not sign in with Google. Please try again.',
  rate_limited: 'Too many sign-in attempts. Please wait a minute and try again.',
};

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [authError, setAuthError] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    // Check if user is already logged in
    async function checkExistingSession() {
      try {
        const res = await fetch('/api/auth/me');
        const data = await res.json();
        if (data.authenticated && data.user) {
          router.replace('/home');
          return;
        }
      } catch {
        // Not logged in
      } finally {
        setIsLoading(false);
      }
    }
    checkExistingSession();

    const error = searchParams.get('error');
    if (error) {
      setAuthError(LOGIN_ERRORS[error] ?? LOGIN_ERRORS.google_failed);
    }
  }, [router, searchParams]);

  const handleGoogleSignIn = () => {
    window.location.href = '/api/auth/google';
  };

  if (isLoading) {
    return (
      <div className={styles.authContainer}>
        <div style={{ textAlign: 'center', color: 'var(--brand)', fontWeight: 700 }}>
          <div className={styles.logoBox} style={{ margin: '0 auto 16px auto', width: '56px', height: '56px' }}>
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

  return (
    <div className={styles.authContainer}>
      <div className={styles.authCard}>
        <div className={styles.authHeader}>
          <div className={styles.authBrandRow}>
            <div className={styles.logoBox} style={{ width: '44px', height: '44px' }}>
              <ReceiptIcon size={32} />
            </div>
            <div className={styles.authBrandText}>
              <span className={styles.authBrandName}>Komnottra</span>
              <span className={styles.authBrandKhmer}>កំណត់ត្រា</span>
            </div>
          </div>
          <div className={styles.authSubtitle}>
            Automated receipt scanning and seamless business expense tracking.
          </div>
        </div>

        {authError && (
          <div className={styles.authErrorBanner}>
            <AlertTriangle size={15} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 6 }} />
            {authError}
          </div>
        )}

        {/* Real Google Sign In Button */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '10px' }}>
          <button
            type="button"
            className={styles.authGoogleBtn}
            onClick={handleGoogleSignIn}
          >
            <svg width="20" height="20" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
              <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z" />
              <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z" />
              <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z" />
            </svg>
            <span>Continue with Google</span>
          </button>
          <div className={styles.authGoogleInfo}>
            Sign in with your Google account to access your company workspace or accept team invitations.
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className={styles.authContainer} />}>
      <LoginForm />
    </Suspense>
  );
}

