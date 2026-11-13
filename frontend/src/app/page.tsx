import { fetchBackend } from '@/lib/bff-client';
import type { Plan } from '@/types';
import LandingPage from './LandingPage';

// Rendered per request so the pricing always matches backend/app/core/plans.py,
// and the build never needs the backend running.
export const dynamic = 'force-dynamic';

async function loadPlans(): Promise<Plan[] | null> {
  try {
    const res = await fetchBackend('/api/plans', { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data.plans) ? data.plans : null;
  } catch {
    return null; // the page still renders; the pricing section says to email us instead
  }
}

export default async function Page() {
  return <LandingPage plans={await loadPlans()} />;
}
