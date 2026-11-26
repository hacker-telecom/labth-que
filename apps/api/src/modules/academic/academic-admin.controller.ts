import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Req } from '@nestjs/common';
import { ApiConflictResponse, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { z } from 'zod';
import { ERROR_BODY_SCHEMA } from '../../common/http/openapi.js';
import { openApiSchema } from '../../common/http/zod-openapi.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser, RequirePermissions } from '../auth/decorators.js';
import {
  type AcademicEntity,
  academicEntitySchema,
  createFacultySchema,
  createLevelSchema,
  createOfferingSchema,
  createProgramSchema,
  createSemesterSchema,
  createSubjectSchema,
  facultyOut,
  impactSchema,
  levelOut,
  offeringOut,
  programOut,
  semesterOut,
  structureSnapshotSchema,
  subjectOut,
  updateFacultySchema,
  updateLevelSchema,
  updateProgramSchema,
  updateSemesterSchema,
  updateSubjectSchema,
} from './academic.schemas.js';
import { AcademicAdminService } from './academic-admin.service.js';

const id = z.uuid();
const anyEntityOut = z.union([facultyOut, programOut, levelOut, semesterOut, subjectOut, offeringOut]);

/**
 * Gestion de la structure universitaire (permission academic.manage).
 * Toute modification est journalisée dans audit_logs.
 */
@ApiTags('Administration — structure universitaire')
@RequirePermissions('academic.manage')
@Controller('admin/academic')
export class AcademicAdminController {
  constructor(private readonly service: AcademicAdminService) {}

  @Get('structure')
  @ApiOperation({ summary: 'Toute la structure, éléments désactivés et archivés compris.' })
  @ApiOkResponse({ schema: openApiSchema(structureSnapshotSchema) })
  snapshot() {
    return this.service.snapshot();
  }

  // --- Facultés et écoles ---------------------------------------------------
  @Post('faculties')
  @ApiCreatedResponse({ schema: openApiSchema(facultyOut) })
  createFaculty(@Body({ schema: createFacultySchema }) body: z.output<typeof createFacultySchema>, @CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.service.createFaculty(body, { id: user.id, req });
  }

  @Patch('faculties/:id')
  @ApiOkResponse({ schema: openApiSchema(facultyOut) })
  updateFaculty(@Param('id', { schema: id }) facultyId: string, @Body({ schema: updateFacultySchema }) body: z.output<typeof updateFacultySchema>, @CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.service.updateFaculty(facultyId, body, { id: user.id, req });
  }

  // --- Filières -------------------------------------------------------------
  @Post('programs')
  @ApiCreatedResponse({ schema: openApiSchema(programOut) })
  createProgram(@Body({ schema: createProgramSchema }) body: z.output<typeof createProgramSchema>, @CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.service.createProgram(body, { id: user.id, req });
  }

  @Patch('programs/:id')
  @ApiOkResponse({ schema: openApiSchema(programOut) })
  updateProgram(@Param('id', { schema: id }) programId: string, @Body({ schema: updateProgramSchema }) body: z.output<typeof updateProgramSchema>, @CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.service.updateProgram(programId, body, { id: user.id, req });
  }

  // --- Niveaux --------------------------------------------------------------
  @Post('levels')
  @ApiCreatedResponse({ schema: openApiSchema(levelOut) })
  createLevel(@Body({ schema: createLevelSchema }) body: z.output<typeof createLevelSchema>, @CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.service.createLevel(body, { id: user.id, req });
  }

  @Patch('levels/:id')
  @ApiOkResponse({ schema: openApiSchema(levelOut) })
  updateLevel(@Param('id', { schema: id }) levelId: string, @Body({ schema: updateLevelSchema }) body: z.output<typeof updateLevelSchema>, @CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.service.updateLevel(levelId, body, { id: user.id, req });
  }

  // --- Semestres ------------------------------------------------------------
  @Post('semesters')
  @ApiCreatedResponse({ schema: openApiSchema(semesterOut) })
  createSemester(@Body({ schema: createSemesterSchema }) body: z.output<typeof createSemesterSchema>, @CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.service.createSemester(body, { id: user.id, req });
  }

  @Patch('semesters/:id')
  @ApiOkResponse({ schema: openApiSchema(semesterOut) })
  updateSemester(@Param('id', { schema: id }) semesterId: string, @Body({ schema: updateSemesterSchema }) body: z.output<typeof updateSemesterSchema>, @CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.service.updateSemester(semesterId, body, { id: user.id, req });
  }

  // --- Matières et rattachements -------------------------------------------
  @Post('subjects')
  @ApiCreatedResponse({ schema: openApiSchema(subjectOut) })
  createSubject(@Body({ schema: createSubjectSchema }) body: z.output<typeof createSubjectSchema>, @CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.service.createSubject(body, { id: user.id, req });
  }

  @Patch('subjects/:id')
  @ApiOkResponse({ schema: openApiSchema(subjectOut) })
  updateSubject(@Param('id', { schema: id }) subjectId: string, @Body({ schema: updateSubjectSchema }) body: z.output<typeof updateSubjectSchema>, @CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.service.updateSubject(subjectId, body, { id: user.id, req });
  }

  @Post('offerings')
  @ApiOperation({ summary: 'Rattache une matière à une filière pour un semestre (tronc commun : plusieurs rattachements).' })
  @ApiCreatedResponse({ schema: openApiSchema(offeringOut) })
  createOffering(@Body({ schema: createOfferingSchema }) body: z.output<typeof createOfferingSchema>, @CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.service.createOffering(body, { id: user.id, req });
  }

  // --- Opérations communes --------------------------------------------------
  @Post(':entity/:id/archive')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Archive l’élément : il disparaît des menus, rien n’est supprimé.' })
  @ApiOkResponse({ schema: openApiSchema(anyEntityOut) })
  archive(@Param('entity', { schema: academicEntitySchema }) entity: AcademicEntity, @Param('id', { schema: id }) entityId: string, @CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.service.archive(entity, entityId, { id: user.id, req });
  }

  @Post(':entity/:id/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sort l’élément des archives et le réactive.' })
  @ApiOkResponse({ schema: openApiSchema(anyEntityOut) })
  restore(@Param('entity', { schema: academicEntitySchema }) entity: AcademicEntity, @Param('id', { schema: id }) entityId: string, @CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.service.restore(entity, entityId, { id: user.id, req });
  }

  @Get(':entity/:id/impact')
  @ApiOperation({ summary: 'Conséquences d’une suppression, à montrer avant confirmation.' })
  @ApiOkResponse({ schema: openApiSchema(impactSchema) })
  impact(@Param('entity', { schema: academicEntitySchema }) entity: AcademicEntity, @Param('id', { schema: id }) entityId: string) {
    return this.service.impact(entity, entityId);
  }

  @Delete(':entity/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Supprime définitivement, si aucun sujet ne perd son classement.' })
  @ApiNoContentResponse()
  @ApiConflictResponse({ schema: ERROR_BODY_SCHEMA, description: 'Suppression bloquée (DELETE_BLOCKED, analyse d’impact dans details).' })
  remove(@Param('entity', { schema: academicEntitySchema }) entity: AcademicEntity, @Param('id', { schema: id }) entityId: string, @CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.service.remove(entity, entityId, { id: user.id, req });
  }
}
