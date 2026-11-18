import { fetchBackend } from '@/lib/bff-client';
import type { Plan } from '@/types';
import LandingPage from './LandingPage';

// Rendered per request so the pricing always matches backend/app/core/plans.py,
// and the build never needs the backend running.
export const dynamic = 'force-dynamic';

async function loadPlans(): Promise<{ plans: Plan[] | null; onlinePayment: boolean }> {
  try {
    const res = await fetchBackend('/api/plans', { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return { plans: null, onlinePayment: false };
    const data = await res.json();
    return { plans: Array.isArray(data.plans) ? data.plans : null, onlinePayment: !!data.onlinePayment };
  } catch {
    // The page still renders; the pricing section says to email us instead.
    return { plans: null, onlinePayment: false };
  }
}

export default async function Page() {
  const { plans, onlinePayment } = await loadPlans();
  return <LandingPage plans={plans} onlinePayment={onlinePayment} />;
}
