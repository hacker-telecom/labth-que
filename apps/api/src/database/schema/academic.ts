import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { archivedAt, id, timestamps } from './_common.js';
import { facultyKind } from './enums.js';

/**
 * Structure universitaire. Rien n'est codé en dur : tout est saisi par
 * l'administration. Conventions communes :
 *  - `is_active = false` : désactivé (masqué des menus publics, conservé) ;
 *  - `archived_at` renseigné : archivé ;
 *  - suppression physique bloquée (ON DELETE RESTRICT) tant que des
 *    éléments en dépendent.
 */

const slugCheck = (name: string, col: AnyPgColumn) =>
  check(name, sql`${col} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`);

export const faculties = pgTable(
  'faculties',
  {
    id: id(),
    kind: facultyKind('kind').notNull(),
    name: varchar('name', { length: 200 }).notNull(),
    shortName: varchar('short_name', { length: 30 }),
    slug: varchar('slug', { length: 120 }).notNull().unique(),
    description: text('description'),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    archivedAt: archivedAt(),
    ...timestamps(),
  },
  (t) => [
    slugCheck('faculties_slug_format', t.slug),
    uniqueIndex('faculties_name_unique').on(sql`lower(${t.name})`),
  ],
);

/** Filières. */
export const programs = pgTable(
  'programs',
  {
    id: id(),
    facultyId: uuid('faculty_id')
      .notNull()
      .references(() => faculties.id, { onDelete: 'restrict' }),
    name: varchar('name', { length: 200 }).notNull(),
    code: varchar('code', { length: 30 }),
    slug: varchar('slug', { length: 120 }).notNull(),
    description: text('description'),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    archivedAt: archivedAt(),
    ...timestamps(),
  },
  (t) => [
    slugCheck('programs_slug_format', t.slug),
    uniqueIndex('programs_faculty_slug_unique').on(t.facultyId, t.slug),
    uniqueIndex('programs_faculty_name_unique').on(
      t.facultyId,
      sql`lower(${t.name})`,
    ),
  ],
);

/** Niveaux (L1, L2, M1…), communs à toute l'université. */
export const academicLevels = pgTable(
  'academic_levels',
  {
    id: id(),
    code: varchar('code', { length: 20 }).notNull().unique(),
    label: varchar('label', { length: 100 }).notNull(),
    /** Cycle libre (Licence, Master, Ingénieur…), saisi par l'administration. */
    cycle: varchar('cycle', { length: 50 }),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    archivedAt: archivedAt(),
    ...timestamps(),
  },
);

export const semesters = pgTable(
  'semesters',
  {
    id: id(),
    levelId: uuid('level_id')
      .notNull()
      .references(() => academicLevels.id, { onDelete: 'restrict' }),
    code: varchar('code', { length: 20 }).notNull(),
    label: varchar('label', { length: 100 }).notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    archivedAt: archivedAt(),
    ...timestamps(),
  },
  (t) => [uniqueIndex('semesters_level_code_unique').on(t.levelId, t.code)],
);

/**
 * Catalogue des matières. Une matière peut être enseignée dans plusieurs
 * filières (tronc commun) : le rattachement se fait par `subject_offerings`.
 */
export const subjects = pgTable(
  'subjects',
  {
    id: id(),
    name: varchar('name', { length: 200 }).notNull(),
    code: varchar('code', { length: 30 }),
    slug: varchar('slug', { length: 150 }).notNull().unique(),
    description: text('description'),
    isActive: boolean('is_active').notNull().default(true),
    archivedAt: archivedAt(),
    ...timestamps(),
  },
  (t) => [
    slugCheck('subjects_slug_format', t.slug),
    index('subjects_name_trgm_idx').using('gin', t.name.op('gin_trgm_ops')),
  ],
);

/** Une matière, enseignée dans une filière, à un semestre donné. */
export const subjectOfferings = pgTable(
  'subject_offerings',
  {
    id: id(),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'restrict' }),
    programId: uuid('program_id')
      .notNull()
      .references(() => programs.id, { onDelete: 'restrict' }),
    semesterId: uuid('semester_id')
      .notNull()
      .references(() => semesters.id, { onDelete: 'restrict' }),
    isActive: boolean('is_active').notNull().default(true),
    archivedAt: archivedAt(),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('subject_offerings_unique').on(
      t.subjectId,
      t.programId,
      t.semesterId,
    ),
    index('subject_offerings_program_semester_idx').on(
      t.programId,
      t.semesterId,
    ),
    index('subject_offerings_subject_semester_idx').on(
      t.subjectId,
      t.semesterId,
    ),
  ],
);
