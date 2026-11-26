import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { Request } from 'express';
import type { z } from 'zod';
import { AppException } from '../../common/errors/app.exception.js';
import { findPgError } from '../../common/errors/pg-errors.js';
import type { Database } from '../../database/client.js';
import {
  academicLevels,
  faculties,
  programs,
  semesters,
  subjectOfferings,
  subjects,
} from '../../database/schema/index.js';
import { DATABASE } from '../../infra/database/database.module.js';
import { AuditService } from '../audit/audit.service.js';
import type {
  AcademicEntity,
  createFacultySchema,
  createLevelSchema,
  createOfferingSchema,
  createProgramSchema,
  createSemesterSchema,
  createSubjectSchema,
  Impact,
  updateFacultySchema,
  updateLevelSchema,
  updateProgramSchema,
  updateSemesterSchema,
  updateSubjectSchema,
} from './academic.schemas.js';
import { slugify, uniqueSlug } from './slug.js';

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];
type Executor = Database | Tx;
type Row = Record<string, unknown> & { id: string };

interface Actor {
  id: string;
  req: Request;
}

/** Tables gérées, avec leur nom dans le journal d'audit et leur libellé. */
const ENTITIES: Record<AcademicEntity, { table: PgTable & { id: PgColumn }; audit: string; label: string }> = {
  faculties: { table: faculties, audit: 'faculty', label: 'Faculté ou école' },
  programs: { table: programs, audit: 'program', label: 'Filière' },
  levels: { table: academicLevels, audit: 'level', label: 'Niveau' },
  semesters: { table: semesters, audit: 'semester', label: 'Semestre' },
  subjects: { table: subjects, audit: 'subject', label: 'Matière' },
  offerings: { table: subjectOfferings, audit: 'offering', label: 'Rattachement' },
};

/** Contraintes d'unicité → champ concerné et message en français. */
const DUPLICATES: Record<string, { field: string; message: string }> = {
  faculties_name_unique: { field: 'name', message: 'Une faculté ou école porte déjà ce nom.' },
  faculties_slug_unique: { field: 'slug', message: 'Cet identifiant d’URL est déjà utilisé.' },
  programs_faculty_name_unique: { field: 'name', message: 'Cet établissement a déjà une filière de ce nom.' },
  programs_faculty_slug_unique: { field: 'slug', message: 'Cet identifiant d’URL est déjà utilisé dans cet établissement.' },
  academic_levels_code_unique: { field: 'code', message: 'Un niveau porte déjà ce code.' },
  semesters_level_code_unique: { field: 'code', message: 'Ce niveau a déjà un semestre avec ce code.' },
  subjects_slug_unique: { field: 'slug', message: 'Cet identifiant d’URL est déjà utilisé.' },
  subject_offerings_unique: { field: 'semesterId', message: 'Cette matière est déjà rattachée à cette filière pour ce semestre.' },
};

/** Dates en ISO 8601 pour les réponses JSON et le journal. */
function serialize<T extends Record<string, unknown>>(row: T): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (key === 'searchVector') continue;
    out[key] = value instanceof Date ? value.toISOString() : value;
  }
  return out as T;
}

const count = (rows: { n: unknown }[]) => Number(rows[0]?.n ?? 0);

@Injectable()
export class AcademicAdminService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  // -------------------------------------------------------------------------
  // Lecture

  async snapshot() {
    const [f, p, l, s, sub, o] = await Promise.all([
      this.db.select().from(faculties).orderBy(asc(faculties.sortOrder), asc(faculties.name)),
      this.db.select().from(programs).orderBy(asc(programs.sortOrder), asc(programs.name)),
      this.db.select().from(academicLevels).orderBy(asc(academicLevels.sortOrder), asc(academicLevels.code)),
      this.db.select().from(semesters).orderBy(asc(semesters.sortOrder), asc(semesters.code)),
      this.db.select().from(subjects).orderBy(asc(subjects.name)),
      this.db.select().from(subjectOfferings),
    ]);
    const strip = <T extends { createdAt: Date; updatedAt: Date }>({ createdAt: _c, updatedAt: _u, ...rest }: T) =>
      serialize(rest);
    return {
      faculties: f.map(strip),
      programs: p.map(strip),
      levels: l.map(strip),
      semesters: s.map(strip),
      subjects: sub.map(strip),
      offerings: o.map(strip),
    };
  }

  // -------------------------------------------------------------------------
  // Création et modification

  async createFaculty(input: z.output<typeof createFacultySchema>, actor: Actor) {
    return this.mutate('faculties', 'create', actor, null, async (tx) => {
      const slug =
        input.slug ??
        (await uniqueSlug(slugify(input.name), async (s) => this.exists(tx, faculties, eq(faculties.slug, s))));
      const [row] = await tx.insert(faculties).values({ ...input, slug }).returning();
      return row;
    });
  }

  async updateFaculty(id: string, input: z.output<typeof updateFacultySchema>, actor: Actor) {
    return this.update('faculties', id, input, actor);
  }

  async createProgram(input: z.output<typeof createProgramSchema>, actor: Actor) {
    await this.assertExists('faculties', input.facultyId, 'facultyId');
    return this.mutate('programs', 'create', actor, null, async (tx) => {
      const slug =
        input.slug ??
        (await uniqueSlug(slugify(input.name), async (s) =>
          this.exists(tx, programs, and(eq(programs.facultyId, input.facultyId), eq(programs.slug, s))),
        ));
      const [row] = await tx.insert(programs).values({ ...input, slug }).returning();
      return row;
    });
  }

  async updateProgram(id: string, input: z.output<typeof updateProgramSchema>, actor: Actor) {
    if (input.facultyId) await this.assertExists('faculties', input.facultyId, 'facultyId');
    return this.update('programs', id, input, actor);
  }

  async createLevel(input: z.output<typeof createLevelSchema>, actor: Actor) {
    return this.mutate('levels', 'create', actor, null, async (tx) => {
      const [row] = await tx.insert(academicLevels).values(input).returning();
      return row;
    });
  }

  async updateLevel(id: string, input: z.output<typeof updateLevelSchema>, actor: Actor) {
    return this.update('levels', id, input, actor);
  }

  async createSemester(input: z.output<typeof createSemesterSchema>, actor: Actor) {
    await this.assertExists('levels', input.levelId, 'levelId');
    return this.mutate('semesters', 'create', actor, null, async (tx) => {
      const [row] = await tx.insert(semesters).values(input).returning();
      return row;
    });
  }

  async updateSemester(id: string, input: z.output<typeof updateSemesterSchema>, actor: Actor) {
    if (input.levelId) await this.assertExists('levels', input.levelId, 'levelId');
    return this.update('semesters', id, input, actor);
  }

  async createSubject(input: z.output<typeof createSubjectSchema>, actor: Actor) {
    return this.mutate('subjects', 'create', actor, null, async (tx) => {
      const slug =
        input.slug ??
        (await uniqueSlug(slugify(input.name), async (s) => this.exists(tx, subjects, eq(subjects.slug, s))));
      const [row] = await tx.insert(subjects).values({ ...input, slug }).returning();
      return row;
    });
  }

  async updateSubject(id: string, input: z.output<typeof updateSubjectSchema>, actor: Actor) {
    return this.update('subjects', id, input, actor);
  }

  async createOffering(input: z.output<typeof createOfferingSchema>, actor: Actor) {
    await this.assertExists('subjects', input.subjectId, 'subjectId');
    await this.assertExists('programs', input.programId, 'programId');
    await this.assertExists('semesters', input.semesterId, 'semesterId');
    return this.mutate('offerings', 'create', actor, null, async (tx) => {
      const [row] = await tx.insert(subjectOfferings).values(input).returning();
      return row;
    });
  }

  // -------------------------------------------------------------------------
  // Archivage, restauration, suppression

  async archive(entity: AcademicEntity, id: string, actor: Actor) {
    return this.setArchived(entity, id, true, actor);
  }

  async restore(entity: AcademicEntity, id: string, actor: Actor) {
    return this.setArchived(entity, id, false, actor);
  }

  async impact(entity: AcademicEntity, id: string, executor: Executor = this.db): Promise<Impact> {
    await this.findOrFail(entity, id, executor);
    const q = async (query: ReturnType<typeof sql>) => count((await executor.execute(query)).rows as { n: unknown }[]);

    switch (entity) {
      case 'faculties': {
        const programCount = await q(sql`SELECT count(*) AS n FROM programs WHERE faculty_id = ${id}`);
        const documents = await q(sql`
          SELECT count(DISTINCT d.id) AS n FROM documents d
          JOIN subject_offerings o ON o.subject_id = d.subject_id AND o.semester_id = d.semester_id
          JOIN programs p ON p.id = o.program_id WHERE p.faculty_id = ${id}`);
        return {
          counts: { programs: programCount, documents, orphanedDocuments: 0 },
          canDelete: programCount === 0,
          blockingReason:
            programCount > 0
              ? `Cet établissement contient ${programCount === 1 ? '1 filière' : `${programCount} filières`}. Supprimez-les ou rattachez-les à un autre établissement d’abord, ou archivez l’établissement.`
              : null,
          consequences: [],
        };
      }
      case 'programs': {
        const offerings = await q(sql`SELECT count(*) AS n FROM subject_offerings WHERE program_id = ${id}`);
        const documents = await q(sql`
          SELECT count(DISTINCT d.id) AS n FROM documents d
          JOIN subject_offerings o ON o.subject_id = d.subject_id AND o.semester_id = d.semester_id
          WHERE o.program_id = ${id}`);
        const orphaned = await q(sql`
          SELECT count(DISTINCT d.id) AS n FROM documents d
          JOIN subject_offerings o ON o.subject_id = d.subject_id AND o.semester_id = d.semester_id
          WHERE o.program_id = ${id}
            AND NOT EXISTS (
              SELECT 1 FROM subject_offerings o2
              WHERE o2.subject_id = d.subject_id AND o2.semester_id = d.semester_id AND o2.program_id <> ${id})`);
        return this.withOrphans({ offerings, documents, orphanedDocuments: orphaned }, offerings, (n) =>
          `Cette filière est la seule à classer ${n}. Archivez-la plutôt : rien n’est perdu et elle disparaît des menus.`);
      }
      case 'levels': {
        const semesterCount = await q(sql`SELECT count(*) AS n FROM semesters WHERE level_id = ${id}`);
        const documents = await q(sql`
          SELECT count(*) AS n FROM documents d JOIN semesters s ON s.id = d.semester_id WHERE s.level_id = ${id}`);
        return {
          counts: { semesters: semesterCount, documents, orphanedDocuments: 0 },
          canDelete: semesterCount === 0,
          blockingReason:
            semesterCount > 0
              ? `Ce niveau contient ${semesterCount === 1 ? '1 semestre' : `${semesterCount} semestres`}. Supprimez-les d’abord, ou archivez le niveau.`
              : null,
          consequences: [],
        };
      }
      case 'semesters': {
        const offerings = await q(sql`SELECT count(*) AS n FROM subject_offerings WHERE semester_id = ${id}`);
        const documents = await q(sql`SELECT count(*) AS n FROM documents WHERE semester_id = ${id}`);
        return this.withOrphans({ offerings, documents, orphanedDocuments: documents }, offerings, (n) =>
          `Ce semestre est utilisé par ${n}. Archivez-le plutôt : rien n’est perdu et il disparaît des menus.`);
      }
      case 'subjects': {
        const offerings = await q(sql`SELECT count(*) AS n FROM subject_offerings WHERE subject_id = ${id}`);
        const documents = await q(sql`SELECT count(*) AS n FROM documents WHERE subject_id = ${id}`);
        return this.withOrphans({ offerings, documents, orphanedDocuments: documents }, offerings, (n) =>
          `Cette matière est utilisée par ${n}. Archivez-la plutôt : rien n’est perdu et elle disparaît des menus.`);
      }
      case 'offerings': {
        const documents = await q(sql`
          SELECT count(*) AS n FROM documents d JOIN subject_offerings o
            ON o.subject_id = d.subject_id AND o.semester_id = d.semester_id WHERE o.id = ${id}`);
        const orphaned = await q(sql`
          SELECT count(*) AS n FROM documents d JOIN subject_offerings o
            ON o.subject_id = d.subject_id AND o.semester_id = d.semester_id
          WHERE o.id = ${id} AND NOT EXISTS (
            SELECT 1 FROM subject_offerings o2
            WHERE o2.subject_id = o.subject_id AND o2.semester_id = o.semester_id AND o2.id <> o.id)`);
        return this.withOrphans({ documents, orphanedDocuments: orphaned }, 0, (n) =>
          `Ce rattachement est le seul à classer ${n}. Archivez-le plutôt.`);
      }
    }
  }

  async remove(entity: AcademicEntity, id: string, actor: Actor): Promise<void> {
    const { table, audit } = ENTITIES[entity];
    await this.db.transaction(async (tx) => {
      // Verrou sur la ligne : l'analyse d'impact et la suppression voient le même état.
      const before = await this.findOrFail(entity, id, tx, true);
      const impact = await this.impact(entity, id, tx);
      if (!impact.canDelete) {
        throw new AppException(HttpStatus.CONFLICT, 'DELETE_BLOCKED', impact.blockingReason ?? 'Suppression impossible.', impact);
      }
      // Rattachements de matières : simple configuration, supprimés avec l'élément.
      if (entity === 'programs') await tx.delete(subjectOfferings).where(eq(subjectOfferings.programId, id));
      if (entity === 'semesters') await tx.delete(subjectOfferings).where(eq(subjectOfferings.semesterId, id));
      if (entity === 'subjects') await tx.delete(subjectOfferings).where(eq(subjectOfferings.subjectId, id));
      await tx.delete(table).where(eq(table.id, id));
      await this.audit.record(
        { actorId: actor.id, action: `academic.${audit}.delete`, targetType: audit, targetId: id, before: serialize(before) },
        actor.req,
        tx,
      );
    });
  }

  // -------------------------------------------------------------------------
  // Outils internes

  private withOrphans(counts: Impact['counts'], offerings: number, blockedMessage: (documents: string) => string): Impact {
    const n = counts.orphanedDocuments;
    return {
      counts,
      canDelete: n === 0,
      blockingReason: n > 0 ? blockedMessage(n === 1 ? '1 sujet' : `${n} sujets`) : null,
      consequences:
        offerings > 0
          ? [offerings === 1 ? '1 rattachement de matière sera supprimé.' : `${offerings} rattachements de matières seront supprimés.`]
          : [],
    };
  }

  private async exists(tx: Executor, table: PgTable, where: ReturnType<typeof and>): Promise<boolean> {
    const rows = await tx.select({ one: sql`1` }).from(table).where(where).limit(1);
    return rows.length > 0;
  }

  private async findOrFail(entity: AcademicEntity, id: string, executor: Executor = this.db, lock = false): Promise<Row> {
    const { table, label } = ENTITIES[entity];
    const query = executor.select().from(table).where(eq(table.id, id)).limit(1);
    const [row] = (lock ? await query.for('update') : await query) as Row[];
    if (!row) throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', `${label} introuvable.`);
    return row;
  }

  private async assertExists(entity: AcademicEntity, id: string, field: string): Promise<void> {
    const { table, label } = ENTITIES[entity];
    if (!(await this.exists(this.db, table, eq(table.id, id)))) {
      throw new AppException(HttpStatus.UNPROCESSABLE_ENTITY, 'PARENT_NOT_FOUND', `${label} introuvable. Rechargez la page : l’élément a peut-être été supprimé entre-temps.`, { field });
    }
  }

  private async update(entity: AcademicEntity, id: string, input: Record<string, unknown>, actor: Actor) {
    const { table } = ENTITIES[entity];
    const changes = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
    return this.mutate(entity, 'update', actor, id, async (tx) => {
      if (Object.keys(changes).length === 0) return this.findOrFail(entity, id, tx);
      const [row] = (await tx.update(table).set(changes).where(eq(table.id, id)).returning()) as Row[];
      return row;
    });
  }

  private async setArchived(entity: AcademicEntity, id: string, archived: boolean, actor: Actor) {
    const { table } = ENTITIES[entity];
    return this.mutate(entity, archived ? 'archive' : 'restore', actor, id, async (tx) => {
      const [row] = (await tx
        .update(table)
        .set(archived ? { archivedAt: new Date(), isActive: false } : { archivedAt: null, isActive: true })
        .where(eq(table.id, id))
        .returning()) as Row[];
      return row;
    });
  }

  /**
   * Exécute une modification dans une transaction, avec son entrée de
   * journal, et traduit les doublons en erreurs compréhensibles.
   */
  private async mutate(
    entity: AcademicEntity,
    verb: string,
    actor: Actor,
    id: string | null,
    work: (tx: Tx) => Promise<Row>,
  ) {
    const { audit } = ENTITIES[entity];
    try {
      return await this.db.transaction(async (tx) => {
        const before = id ? serialize(await this.findOrFail(entity, id, tx, true)) : null;
        const after = serialize(await work(tx));
        await this.audit.record(
          { actorId: actor.id, action: `academic.${audit}.${verb}`, targetType: audit, targetId: after.id, before, after },
          actor.req,
          tx,
        );
        const { createdAt: _c, updatedAt: _u, ...publicRow } = after;
        return publicRow;
      });
    } catch (error) {
      const pg = findPgError(error);
      const duplicate = pg?.code === '23505' && pg.constraint ? DUPLICATES[pg.constraint] : undefined;
      if (duplicate) {
        throw new AppException(HttpStatus.CONFLICT, 'DUPLICATE', duplicate.message, {
          field: duplicate.field,
          constraint: pg?.constraint,
        });
      }
      throw error;
    }
  }
}

// Utilisé par le contrôleur public pour filtrer les éléments visibles.
export const visible = {
  faculty: and(eq(faculties.isActive, true), sql`${faculties.archivedAt} IS NULL`),
  program: and(eq(programs.isActive, true), sql`${programs.archivedAt} IS NULL`),
  level: and(eq(academicLevels.isActive, true), sql`${academicLevels.archivedAt} IS NULL`),
  semester: and(eq(semesters.isActive, true), sql`${semesters.archivedAt} IS NULL`),
  subject: and(eq(subjects.isActive, true), sql`${subjects.archivedAt} IS NULL`),
  offering: and(eq(subjectOfferings.isActive, true), sql`${subjectOfferings.archivedAt} IS NULL`),
};
