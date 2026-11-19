import {
  index,
  jsonb,
  pgTable,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { createdAt, id } from './_common.js';
import { users } from './users.js';

/**
 * Journal des opérations sensibles, en ajout seul :
 *  - le rôle applicatif n'a que SELECT et INSERT sur cette table ;
 *  - un trigger refuse UPDATE, DELETE et TRUNCATE, quel que soit le rôle
 *    (hors superutilisateur qui désactiverait délibérément le trigger).
 * Conséquence voulue : un utilisateur référencé ici ne peut pas être
 * supprimé physiquement ; il est désactivé ou anonymisé.
 */
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: id(),
    actorId: uuid('actor_id').references(() => users.id, {
      onDelete: 'restrict',
    }),
    action: varchar('action', { length: 100 }).notNull(),
    targetType: varchar('target_type', { length: 50 }),
    targetId: uuid('target_id'),
    before: jsonb('before'),
    after: jsonb('after'),
    ipHash: varchar('ip_hash', { length: 64 }),
    userAgent: varchar('user_agent', { length: 500 }),
    requestId: varchar('request_id', { length: 64 }),
    createdAt: createdAt(),
  },
  (t) => [
    index('audit_logs_created_idx').on(t.createdAt),
    index('audit_logs_target_idx').on(t.targetType, t.targetId),
    index('audit_logs_actor_idx').on(t.actorId, t.createdAt),
    index('audit_logs_action_idx').on(t.action, t.createdAt),
  ],
);
