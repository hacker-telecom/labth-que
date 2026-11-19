import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AppException } from './app.exception.js';
import {
  DEFAULTS_BY_STATUS,
  type ErrorBody,
  ErrorCode,
  INTERNAL_ERROR_MESSAGE,
} from './error-codes.js';
import { findPgError, mapPgError } from './pg-errors.js';

/**
 * Gestion centralisée des erreurs : une seule forme de réponse
 * ({ statusCode, code, message, details?, requestId }), des messages en
 * français, aucune fuite de détail interne (pile d'appels, SQL, chemins).
 * Les erreurs 5xx sont journalisées avec leur cause complète.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Erreurs');

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request & { id?: unknown }>();
    const response = http.getResponse<Response>();
    const requestId = request.id !== undefined ? String(request.id) : undefined;

    const body: ErrorBody = { ...this.toBody(exception), requestId };

    if (body.statusCode >= 500 && body.statusCode !== HttpStatus.SERVICE_UNAVAILABLE) {
      this.logger.error(
        { err: exception, requestId, method: request.method, url: request.originalUrl },
        'Erreur interne',
      );
    } else if (body.code === ErrorCode.CONFLICT || body.code === ErrorCode.DEPENDENCY_CONFLICT || body.code === ErrorCode.BUSINESS_RULE_VIOLATION) {
      this.logger.warn({ requestId, constraint: body.details }, body.message);
    }

    if (response.headersSent) {
      // La réponse a déjà commencé (flux, téléchargement) : on ne peut que couper.
      response.end();
      return;
    }
    response.status(body.statusCode).json(body);
  }

  private toBody(exception: unknown): ErrorBody {
    if (exception instanceof AppException) {
      const body: ErrorBody = {
        statusCode: exception.getStatus(),
        code: exception.code,
        message: exception.message,
      };
      if (exception.details !== undefined) body.details = exception.details;
      return body;
    }

    // Erreurs du lecteur de corps de requête (body-parser), enveloppées ou non par NestJS.
    const parserType =
      (exception as { type?: unknown } | null)?.type ??
      ((exception as { cause?: { type?: unknown } } | null)?.cause?.type);
    if (parserType === 'entity.parse.failed') {
      return { statusCode: 400, code: ErrorCode.BAD_REQUEST, message: 'Corps de requête JSON invalide.' };
    }
    if (parserType === 'entity.too.large') {
      return { statusCode: 413, ...DEFAULTS_BY_STATUS[413] };
    }

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const defaults = DEFAULTS_BY_STATUS[statusCode] ?? {
        code: statusCode >= 500 ? ErrorCode.INTERNAL_ERROR : ErrorCode.BAD_REQUEST,
        message: statusCode >= 500 ? INTERNAL_ERROR_MESSAGE : 'Requête invalide.',
      };
      const body: ErrorBody = { statusCode, ...defaults };
      const raw = exception.getResponse();
      // Résultat détaillé des sondes de santé (Terminus) : utile à l'exploitation.
      if (raw && typeof raw === 'object' && 'status' in raw && 'details' in raw) {
        body.details = (raw as { details: unknown }).details;
      }
      return body;
    }

    const pgError = findPgError(exception);
    const mapped = pgError ? mapPgError(pgError) : undefined;
    if (mapped) {
      const body: ErrorBody = { statusCode: mapped.status, code: mapped.code, message: mapped.message };
      if (mapped.constraint) body.details = { constraint: mapped.constraint };
      return body;
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: ErrorCode.INTERNAL_ERROR,
      message: INTERNAL_ERROR_MESSAGE,
    };
  }
}
