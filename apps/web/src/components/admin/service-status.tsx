import { StatusPill } from '@/components/ui/status';

export type ProbeState = 'up' | 'down' | 'unknown';

export interface ServiceStatusData {
  /** L'API a répondu (même pour signaler une panne). */
  apiReachable: boolean;
  database: ProbeState;
  redis: ProbeState;
  checkedAt: Date;
}

const services: { key: 'database' | 'redis'; name: string; role: string }[] = [
  { key: 'database', name: 'Base de données', role: 'Documents, comptes et structure universitaire.' },
  { key: 'redis', name: 'Cache et files de tâches', role: 'Limitation des requêtes ; traitement des fichiers déposés.' },
];

function Probe({ state }: { state: ProbeState }) {
  if (state === 'up') return <StatusPill tone="succes">Opérationnel</StatusPill>;
  if (state === 'down') return <StatusPill tone="erreur">Injoignable</StatusPill>;
  return <StatusPill tone="inconnu">Non vérifié</StatusPill>;
}

const timeFormat = new Intl.DateTimeFormat('fr-FR', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZone: 'Africa/Ouagadougou',
});

/** Affichage de l'état du service (composant de présentation, sans accès réseau). */
export function ServiceStatusView({ status }: { status: ServiceStatusData }) {
  return (
    <div>
      {!status.apiReachable && (
        <p role="alert" className="mb-4 rounded-doux bg-erreur-fond px-4 py-3 text-erreur">
          L’API ne répond pas. Vérifiez que le service « api » est démarré, puis actualisez.
        </p>
      )}
      <ul className="divide-y divide-trait border-y border-trait">
        <li className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div>
            <p className="font-semibold text-texte">API</p>
            <p className="text-petit text-texte-doux">Reçoit et traite les demandes du site.</p>
          </div>
          <Probe state={status.apiReachable ? 'up' : 'down'} />
        </li>
        {services.map((service) => (
          <li key={service.key} className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div>
              <p className="font-semibold text-texte">{service.name}</p>
              <p className="text-petit text-texte-doux">{service.role}</p>
            </div>
            <Probe state={status[service.key]} />
          </li>
        ))}
      </ul>
      <p className="mt-3 text-petit text-texte-doux">
        Vérifié à <time dateTime={status.checkedAt.toISOString()}>{timeFormat.format(status.checkedAt)}</time>{' '}
        (heure de Ouagadougou).
      </p>
    </div>
  );
}
