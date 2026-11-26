import { Controller, Get, HttpStatus, Inject, Param } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { AppException } from '../../common/errors/app.exception.js';
import { ERROR_BODY_SCHEMA } from '../../common/http/openapi.js';
import { openApiSchema } from '../../common/http/zod-openapi.js';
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
import { publicProgramSchema, publicTreeSchema } from './academic.schemas.js';
import { visible } from './academic-admin.service.js';

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(120);

/** Structure publique : seuls les éléments actifs et non archivés apparaissent. */
@ApiTags('Structure universitaire')
@Controller('academic')
export class AcademicPublicController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Get('tree')
  @ApiOperation({ summary: 'Établissements et leurs filières, pour les menus et filtres.' })
  @ApiOkResponse({ schema: openApiSchema(publicTreeSchema) })
  async tree(): Promise<z.infer<typeof publicTreeSchema>> {
    const rows = await this.db
      .select({
        faculty: { id: faculties.id, kind: faculties.kind, name: faculties.name, shortName: faculties.shortName, slug: faculties.slug },
        program: { id: programs.id, name: programs.name, code: programs.code, slug: programs.slug },
      })
      .from(faculties)
      .leftJoin(programs, and(eq(programs.facultyId, faculties.id), visible.program))
      .where(visible.faculty)
      .orderBy(asc(faculties.sortOrder), asc(faculties.name), asc(programs.sortOrder), asc(programs.name));

    const byId = new Map<string, z.infer<typeof publicTreeSchema>['faculties'][number]>();
    for (const row of rows) {
      let faculty = byId.get(row.faculty.id);
      if (!faculty) {
        faculty = { ...row.faculty, programs: [] };
        byId.set(row.faculty.id, faculty);
      }
      if (row.program) faculty.programs.push(row.program);
    }
    return { faculties: [...byId.values()] };
  }

  @Get('programs/:facultySlug/:programSlug')
  @ApiOperation({ summary: 'Une filière : ses niveaux, semestres et matières.' })
  @ApiOkResponse({ schema: openApiSchema(publicProgramSchema) })
  @ApiNotFoundResponse({ schema: ERROR_BODY_SCHEMA })
  async program(
    @Param('facultySlug', { schema: slug }) facultySlug: string,
    @Param('programSlug', { schema: slug }) programSlug: string,
  ): Promise<z.infer<typeof publicProgramSchema>> {
    const [found] = await this.db
      .select({
        faculty: { id: faculties.id, kind: faculties.kind, name: faculties.name, shortName: faculties.shortName, slug: faculties.slug },
        program: { id: programs.id, name: programs.name, code: programs.code, slug: programs.slug, description: programs.description },
      })
      .from(programs)
      .innerJoin(faculties, eq(faculties.id, programs.facultyId))
      .where(and(eq(faculties.slug, facultySlug), eq(programs.slug, programSlug), visible.faculty, visible.program))
      .limit(1);
    if (!found) throw new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Filière introuvable.');

    const rows = await this.db
      .select({
        level: { id: academicLevels.id, code: academicLevels.code, label: academicLevels.label },
        semester: { id: semesters.id, code: semesters.code, label: semesters.label },
        subject: { id: subjects.id, name: subjects.name, code: subjects.code, slug: subjects.slug },
      })
      .from(subjectOfferings)
      .innerJoin(subjects, eq(subjects.id, subjectOfferings.subjectId))
      .innerJoin(semesters, eq(semesters.id, subjectOfferings.semesterId))
      .innerJoin(academicLevels, eq(academicLevels.id, semesters.levelId))
      .where(and(eq(subjectOfferings.programId, found.program.id), visible.offering, visible.subject, visible.semester, visible.level))
      .orderBy(asc(academicLevels.sortOrder), asc(academicLevels.code), asc(semesters.sortOrder), asc(semesters.code), asc(subjects.name));

    type Level = z.infer<typeof publicProgramSchema>['levels'][number];
    const levels = new Map<string, Level>();
    for (const row of rows) {
      let level = levels.get(row.level.id);
      if (!level) {
        level = { ...row.level, semesters: [] };
        levels.set(row.level.id, level);
      }
      let semester = level.semesters.find((s) => s.id === row.semester.id);
      if (!semester) {
        semester = { ...row.semester, subjects: [] };
        level.semesters.push(semester);
      }
      semester.subjects.push(row.subject);
    }
    return { ...found, levels: [...levels.values()] };
  }
}
