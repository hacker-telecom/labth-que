import type { paths } from '@/lib/api/schema';

export type Snapshot =
  paths['/api/admin/academic/structure']['get']['responses'][200]['content']['application/json'];
export type Faculty = Snapshot['faculties'][number];
export type Program = Snapshot['programs'][number];
export type Level = Snapshot['levels'][number];
export type Semester = Snapshot['semesters'][number];
export type Subject = Snapshot['subjects'][number];
export type Offering = Snapshot['offerings'][number];

export type Entity = 'faculties' | 'programs' | 'levels' | 'semesters' | 'subjects' | 'offerings';

export type Impact =
  paths['/api/admin/academic/{entity}/{id}/impact']['get']['responses'][200]['content']['application/json'];

/** Libellés au singulier, avec l'article défini, pour les messages. */
export const entityNoun: Record<Entity, { label: string; the: string; feminine: boolean }> = {
  faculties: { label: 'Établissement', the: 'l’établissement', feminine: false },
  programs: { label: 'Filière', the: 'la filière', feminine: true },
  levels: { label: 'Niveau', the: 'le niveau', feminine: false },
  semesters: { label: 'Semestre', the: 'le semestre', feminine: false },
  subjects: { label: 'Matière', the: 'la matière', feminine: true },
  offerings: { label: 'Rattachement', the: 'le rattachement', feminine: false },
};

export interface ItemState {
  isActive: boolean;
  archivedAt: string | null;
}
