import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { hashIp } from '../../common/http/client.js';
import { openApiSchema } from '../../common/http/zod-openapi.js';
import type { AppConfig } from '../../config/env.js';
import { StorageService } from '../../infra/storage/storage.service.js';
import type { AuthenticatedRequest, AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser, RequirePermissions } from '../auth/decorators.js';
import {
  addVersionSchema,
  adminDocumentSchema,
  adminListQuerySchema,
  adminListSchema,
  archiveSchema,
  documentDetailSchema,
  fileQuerySchema,
  reportOutSchema,
  reportSchema,
  reportsQuerySchema,
  searchQuerySchema,
  searchResultSchema,
  updateDocumentSchema,
  updateReportSchema,
  uploadDocumentSchema,
  uploadResultSchema,
} from './documents.schemas.js';
import { DocumentsService, type UploadedFile as Upload } from './documents.service.js';
import { sendStoredFile } from './file-response.js';

const id = z.uuid();

const uploadBody = (extra: Record<string, unknown>) => ({
  schema: {
    type: 'object' as const,
    required: ['file'],
    properties: { file: { type: 'string', format: 'binary', description: 'PDF, DOCX, JPG ou PNG' }, ...extra },
  },
});

/** Consultation publique : documents publiés uniquement. */
@ApiTags('Bibliothèque')
@Controller('documents')
export class DocumentsController {
  private readonly ipSalt: string;

  constructor(
    private readonly documents: DocumentsService,
    private readonly storage: StorageService,
    config: ConfigService<AppConfig, true>,
  ) {
    this.ipSalt = config.get('IP_HASH_SALT', { infer: true });
  }

  @Get()
  @ApiOperation({ summary: 'Recherche : mots-clés et contenu (OCR compris), filtres combinables.' })
  @ApiOkResponse({ schema: openApiSchema(searchResultSchema) })
  search(@Query({ schema: searchQuerySchema }) query: z.output<typeof searchQuerySchema>) {
    return this.documents.search(query);
  }

  @Get(':id')
  @ApiOkResponse({ schema: openApiSchema(documentDetailSchema) })
  get(@Param('id', { schema: id }) documentId: string) {
    return this.documents.getPublished(documentId);
  }

  @Get(':id/file')
  @ApiOperation({ summary: 'Fichier du document (plages HTTP acceptées). download=1 : téléchargement compté.' })
  async file(
    @Param('id', { schema: id }) documentId: string,
    @Query({ schema: fileQuerySchema }) query: z.output<typeof fileQuerySchema>,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ): Promise<void> {
    const file = await this.documents.getPublishedFile(documentId, query.variant);
    const download = query.download === '1';
    // Un téléchargement compte une fois, pas à chaque plage demandée.
    const firstChunk = !req.headers.range || String(req.headers.range).startsWith('bytes=0-');
    if (download && firstChunk) {
      await this.documents.recordDownload(documentId, file.fileId, req.auth?.id ?? null, hashIp(req.ip, this.ipSalt));
    }
    await sendStoredFile(this.storage, req, res, file, download ? 'attachment' : 'inline');
  }

  @Post(':id/reports')
  @Throttle({ default: { limit: 5, ttl: 60 * 60_000 } })
  @ApiOperation({ summary: 'Signale une erreur sur un document (compte facultatif).' })
  @ApiCreatedResponse({ schema: openApiSchema(z.object({ id: z.uuid() })) })
  report(
    @Param('id', { schema: id }) documentId: string,
    @Body({ schema: reportSchema }) body: z.output<typeof reportSchema>,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.documents.report(documentId, body, req.auth?.id ?? null, hashIp(req.ip, this.ipSalt));
  }
}

/** Gestion de la bibliothèque (permission documents.manage). */
@ApiTags('Administration — bibliothèque')
@RequirePermissions('documents.manage')
@Controller('admin/documents')
export class DocumentsAdminController {
  constructor(
    private readonly documents: DocumentsService,
    private readonly storage: StorageService,
  ) {}

  @Get()
  @ApiOkResponse({ schema: openApiSchema(adminListSchema) })
  list(@Query({ schema: adminListQuerySchema }) query: z.output<typeof adminListQuerySchema>) {
    return this.documents.listAdmin(query);
  }

  @Post()
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody(uploadBody(openApiSchema(uploadDocumentSchema).properties ?? {}))
  @ApiOperation({
    summary: 'Dépose un sujet : type réel vérifié, doublons détectés, analyse et extraction en arrière-plan.',
  })
  @ApiCreatedResponse({ schema: openApiSchema(uploadResultSchema) })
  create(
    @UploadedFile() file: Upload | undefined,
    @Body({ schema: uploadDocumentSchema }) body: z.output<typeof uploadDocumentSchema>,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.documents.create(file as Upload, body, { id: user.id, req });
  }

  @Get(':id')
  @ApiOkResponse({ schema: openApiSchema(adminDocumentSchema) })
  get(@Param('id', { schema: id }) documentId: string) {
    return this.documents.getAdmin(documentId);
  }

  @Patch(':id')
  @ApiOkResponse({ schema: openApiSchema(adminDocumentSchema) })
  update(
    @Param('id', { schema: id }) documentId: string,
    @Body({ schema: updateDocumentSchema }) body: z.output<typeof updateDocumentSchema>,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.documents.update(documentId, body, { id: user.id, req });
  }

  @Post(':id/versions')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody(uploadBody({ changeNote: { type: 'string' } }))
  @ApiOperation({ summary: 'Nouvelle version du fichier ; elle devient courante une fois traitée.' })
  @ApiCreatedResponse({ schema: openApiSchema(uploadResultSchema) })
  addVersion(
    @Param('id', { schema: id }) documentId: string,
    @UploadedFile() file: Upload | undefined,
    @Body({ schema: addVersionSchema }) body: z.output<typeof addVersionSchema>,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.documents.addVersion(documentId, file as Upload, body.changeNote, { id: user.id, req });
  }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ schema: openApiSchema(adminDocumentSchema) })
  publish(@Param('id', { schema: id }) documentId: string, @CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.documents.publish(documentId, { id: user.id, req });
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ schema: openApiSchema(adminDocumentSchema) })
  archive(
    @Param('id', { schema: id }) documentId: string,
    @Body({ schema: archiveSchema }) body: z.output<typeof archiveSchema>,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.documents.archive(documentId, body.reason, { id: user.id, req });
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ schema: openApiSchema(adminDocumentSchema) })
  restore(@Param('id', { schema: id }) documentId: string, @CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.documents.restore(documentId, { id: user.id, req });
  }

  @Post(':id/reprocess')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ schema: openApiSchema(adminDocumentSchema) })
  reprocess(@Param('id', { schema: id }) documentId: string, @CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.documents.reprocess(documentId, { id: user.id, req });
  }

  @Get(':id/versions/:versionId/file')
  @ApiOperation({ summary: 'Fichier d’une version (contrôle avant publication). Jamais un fichier non analysé ou infecté.' })
  async versionFile(
    @Param('id', { schema: id }) documentId: string,
    @Param('versionId', { schema: id }) versionId: string,
    @Query({ schema: fileQuerySchema }) query: z.output<typeof fileQuerySchema>,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const file = await this.documents.getAdminFile(documentId, versionId, query.variant);
    await sendStoredFile(this.storage, req, res, file, query.download === '1' ? 'attachment' : 'inline');
  }
}

/** Signalements (permission reports.handle). */
@ApiTags('Administration — signalements')
@RequirePermissions('reports.handle')
@Controller('admin/reports')
export class ReportsAdminController {
  constructor(private readonly documents: DocumentsService) {}

  @Get()
  @ApiOkResponse({ schema: openApiSchema(z.array(reportOutSchema)) })
  list(@Query({ schema: reportsQuerySchema }) query: z.output<typeof reportsQuerySchema>) {
    return this.documents.listReports(query.status, query.page);
  }

  @Patch(':id')
  @ApiOkResponse({ schema: openApiSchema(reportOutSchema) })
  update(
    @Param('id', { schema: id }) reportId: string,
    @Body({ schema: updateReportSchema }) body: z.output<typeof updateReportSchema>,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.documents.updateReport(reportId, body, { id: user.id, req });
  }
}
