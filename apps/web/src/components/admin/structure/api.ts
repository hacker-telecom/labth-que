import { browserApi } from '@/lib/api/browser';
import type { Entity } from './types';

type Body = Record<string, unknown>;

/**
 * Appels de création et de modification, un par entité : chaque chemin reste
 * littéral, donc vérifié par les types générés depuis l'OpenAPI de l'API.
 * (Le corps est validé par l'API ; les formulaires le construisent champ par champ.)
 */
export const createEntity: Record<Exclude<Entity, 'offerings'> | 'offerings', (body: Body) => Promise<{ error?: unknown; response: Response }>> = {
  faculties: (body) => browserApi.POST('/api/admin/academic/faculties', { body: body as never }),
  programs: (body) => browserApi.POST('/api/admin/academic/programs', { body: body as never }),
  levels: (body) => browserApi.POST('/api/admin/academic/levels', { body: body as never }),
  semesters: (body) => browserApi.POST('/api/admin/academic/semesters', { body: body as never }),
  subjects: (body) => browserApi.POST('/api/admin/academic/subjects', { body: body as never }),
  offerings: (body) => browserApi.POST('/api/admin/academic/offerings', { body: body as never }),
};

export const updateEntity: Record<Exclude<Entity, 'offerings'>, (id: string, body: Body) => Promise<{ error?: unknown; response: Response }>> = {
  faculties: (id, body) => browserApi.PATCH('/api/admin/academic/faculties/{id}', { params: { path: { id } }, body: body as never }),
  programs: (id, body) => browserApi.PATCH('/api/admin/academic/programs/{id}', { params: { path: { id } }, body: body as never }),
  levels: (id, body) => browserApi.PATCH('/api/admin/academic/levels/{id}', { params: { path: { id } }, body: body as never }),
  semesters: (id, body) => browserApi.PATCH('/api/admin/academic/semesters/{id}', { params: { path: { id } }, body: body as never }),
  subjects: (id, body) => browserApi.PATCH('/api/admin/academic/subjects/{id}', { params: { path: { id } }, body: body as never }),
};
