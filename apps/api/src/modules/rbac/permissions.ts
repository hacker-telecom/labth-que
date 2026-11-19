/**
 * Catalogue des permissions. Source unique de vérité : synchronisé en base
 * par `npm run db:seed:system`, et utilisé par les guards de l'API.
 */
export const PERMISSIONS = {
  'documents.submit': 'Proposer des sujets',
  'corrections.submit': 'Proposer des corrigés',
  'ai.use': "Utiliser l'assistant IA",
  'ai.generate_correction': 'Demander une proposition de corrigé générée par IA',
  'corrections.validate_as_teacher': 'Valider un corrigé en tant qu’enseignant vérifié',
  'submissions.review': 'Modérer les contributions',
  'reports.handle': 'Traiter les signalements',
  'documents.manage': 'Gérer tous les documents (métadonnées, versions, archivage, import en masse)',
  'corrections.manage': 'Gérer tous les corrigés',
  'academic.manage': 'Gérer la structure universitaire',
  'users.manage': 'Gérer les comptes utilisateurs',
  'teachers.verify': 'Certifier les enseignants',
  'roles.manage': 'Gérer les rôles et leurs permissions',
  'ai.configure': "Paramétrer l'intelligence artificielle",
  'audit.read': "Consulter le journal d'activité",
  'stats.read': 'Consulter les statistiques',
  'settings.manage': 'Gérer les paramètres et les sauvegardes',
} as const;

export type Permission = keyof typeof PERMISSIONS;

export const SYSTEM_ROLES = {
  STUDENT: 'Étudiant',
  TEACHER: 'Enseignant',
  MODERATOR: 'Modérateur',
  ADMIN: 'Administrateur',
} as const;

export type SystemRole = keyof typeof SYSTEM_ROLES;

const CONTRIBUTOR: Permission[] = [
  'documents.submit',
  'corrections.submit',
  'ai.use',
];

export const SYSTEM_ROLE_PERMISSIONS: Record<SystemRole, Permission[]> = {
  STUDENT: CONTRIBUTOR,
  // Attribué par un administrateur, en même temps que la certification
  // (users.teacher_verified_at).
  TEACHER: [
    ...CONTRIBUTOR,
    'ai.generate_correction',
    'corrections.validate_as_teacher',
  ],
  MODERATOR: [
    ...CONTRIBUTOR,
    'submissions.review',
    'reports.handle',
    'stats.read',
  ],
  ADMIN: Object.keys(PERMISSIONS) as Permission[],
};

/** Rôle attribué à toute inscription. */
export const DEFAULT_ROLE: SystemRole = 'STUDENT';
