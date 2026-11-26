import { HttpStatus } from '@nestjs/common';

/** Codes d'erreur stables renvoyés par l'API (le frontend s'appuie dessus, pas sur les messages). */
export const ErrorCode = {
  BAD_REQUEST: 'BAD_REQUEST',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  METHOD_NOT_ALLOWED: 'METHOD_NOT_ALLOWED',
  CONFLICT: 'CONFLICT',
  DEPENDENCY_CONFLICT: 'DEPENDENCY_CONFLICT',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  UNSUPPORTED_MEDIA_TYPE: 'UNSUPPORTED_MEDIA_TYPE',
  BUSINESS_RULE_VIOLATION: 'BUSINESS_RULE_VIOLATION',
  TOO_MANY_REQUESTS: 'TOO_MANY_REQUESTS',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

/** Code et message par défaut pour chaque statut HTTP. */
export const DEFAULTS_BY_STATUS: Record<number, { code: ErrorCode; message: string }> = {
  [HttpStatus.BAD_REQUEST]: { code: ErrorCode.BAD_REQUEST, message: 'Requête invalide.' },
  [HttpStatus.UNAUTHORIZED]: { code: ErrorCode.UNAUTHORIZED, message: 'Authentification requise.' },
  [HttpStatus.FORBIDDEN]: { code: ErrorCode.FORBIDDEN, message: 'Accès refusé.' },
  [HttpStatus.NOT_FOUND]: { code: ErrorCode.NOT_FOUND, message: 'Ressource introuvable.' },
  [HttpStatus.METHOD_NOT_ALLOWED]: { code: ErrorCode.METHOD_NOT_ALLOWED, message: 'Méthode non autorisée.' },
  [HttpStatus.CONFLICT]: { code: ErrorCode.CONFLICT, message: 'Conflit avec l’état actuel des données.' },
  [HttpStatus.PAYLOAD_TOO_LARGE]: { code: ErrorCode.PAYLOAD_TOO_LARGE, message: 'Contenu trop volumineux.' },
  [HttpStatus.UNSUPPORTED_MEDIA_TYPE]: { code: ErrorCode.UNSUPPORTED_MEDIA_TYPE, message: 'Type de contenu non pris en charge.' },
  [HttpStatus.UNPROCESSABLE_ENTITY]: { code: ErrorCode.BUSINESS_RULE_VIOLATION, message: 'Opération refusée par une règle de gestion.' },
  [HttpStatus.TOO_MANY_REQUESTS]: { code: ErrorCode.TOO_MANY_REQUESTS, message: 'Trop de requêtes. Réessayez dans quelques instants.' },
  [HttpStatus.SERVICE_UNAVAILABLE]: { code: ErrorCode.SERVICE_UNAVAILABLE, message: 'Service temporairement indisponible.' },
};

export const INTERNAL_ERROR_MESSAGE =
  'Une erreur interne est survenue. Communiquez la référence ci-jointe au support si le problème persiste.';

/** Format unique des réponses d'erreur. */
export interface ErrorBody {
  statusCode: number;
  /** Code de ErrorCode, ou code métier propre à un module (ex. DELETE_BLOCKED). */
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
}
