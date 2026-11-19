import 'server-only';
import { connection } from 'next/server';
import { serverApi } from '@/lib/api/server';
import { type ProbeState, type ServiceStatusData, ServiceStatusView } from './service-status';

const TIMEOUT_MS = 3_000;

function probeState(details: unknown, key: string): ProbeState {
  const probe = (details as Record<string, { status?: string }> | undefined)?.[key];
  if (probe?.status === 'up') return 'up';
  if (probe?.status === 'down') return 'down';
  return 'unknown';
}

/** Interroge /api/health/ready à chaque affichage (jamais mis en cache). */
export async function getServiceStatus(): Promise<ServiceStatusData> {
  // Rendu à chaque requête, jamais pré-rendu au build.
  await connection();
  const checkedAt = new Date();
  try {
    const { data, error } = await serverApi.GET('/api/health/ready', {
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // 200 : résultat Terminus ; 503 : format d'erreur commun, sondes dans `details`.
    const details = data?.details ?? error?.details;
    return {
      apiReachable: true,
      database: probeState(details, 'database'),
      redis: probeState(details, 'redis'),
      checkedAt,
    };
  } catch {
    return { apiReachable: false, database: 'unknown', redis: 'unknown', checkedAt };
  }
}

export async function ServiceStatus() {
  return <ServiceStatusView status={await getServiceStatus()} />;
}
