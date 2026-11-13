'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { OnboardingWizard } from '@/components/onboarding/OnboardingWizard';
import { useCurrentUser } from '@/hooks/useSession';
import { QueryProvider } from '@/lib/queryClient';

/** Signed-in users only; someone with no workspace yet gets the first-workspace setup on the dashboard. */
function NewWorkspace() {
  const router = useRouter();
  const { currentUser, isAuthLoading } = useCurrentUser();

  useEffect(() => {
    if (isAuthLoading) return;
    if (!currentUser) router.replace('/login');
    else if (!currentUser.workspaceId) router.replace('/home');
  }, [isAuthLoading, currentUser, router]);

  if (!currentUser?.workspaceId) return null;
  return <OnboardingWizard mode="another" />;
}

export default function NewWorkspacePage() {
  return (
    <QueryProvider>
      <NewWorkspace />
    </QueryProvider>
  );
}
