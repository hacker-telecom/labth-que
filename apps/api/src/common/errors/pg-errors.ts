import { HttpStatus } from '@nestjs/common';
import { ErrorCode } from './error-codes.js';

/** Erreur PostgreSQL telle que renvoyée par le pilote `pg`. */
export interface PgError {
  code: string;
  constraint?: string;
  message: string;
}

export interface MappedDbError {
  status: number;
  code: ErrorCode;
  message: string;
  constraint?: string;
}

/**
 * Retrouve l'erreur PostgreSQL d'origine, qu'elle soit levée directement par
 * `pg` ou enveloppée par Drizzle (propriété `cause`).
 */
export function findPgError(error: unknown, depth = 0): PgError | undefined {
  if (!error || typeof error !== 'object' || depth > 3) return undefined;
  const e = error as Record<string, unknown>;
  if (typeof e.code === 'string' && /^[0-9A-Z]{5}$/.test(e.code) && 'severity' in e) {
    return e as unknown as PgError;
  }
  return findPgError(e.cause, depth + 1);
}

/**
 * Traduit les erreurs PostgreSQL « attendues » (contraintes) en réponses HTTP
 * compréhensibles. Le message SQL n'est JAMAIS renvoyé au client ; seul le
 * nom de la contrainte l'est, pour que le frontend puisse cibler le champ.
 * Les autres erreurs restent des erreurs internes (500).
 */
export function mapPgError(error: PgError): MappedDbError | undefined {
  switch (error.code) {
    case '23505':
      return {
        status: HttpStatus.CONFLICT,
        code: ErrorCode.CONFLICT,
        message: 'Un élément identique existe déjà.',
        constraint: error.constraint,
      };
    case '23503':
      return {
        status: HttpStatus.CONFLICT,
        code: ErrorCode.DEPENDENCY_CONFLICT,
        message:
          'Opération impossible : d’autres éléments dépendent de celui-ci, ou un élément référencé n’existe pas.',
        constraint: error.constraint,
      };
    case '23514':
    case '23502':
      return {
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        code: ErrorCode.BUSINESS_RULE_VIOLATION,
        message: 'Opération refusée par une règle de cohérence des données.',
        constraint: error.constraint,
      };
    case '22P02':
      return {
        status: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Identifiant ou valeur au format invalide.',
      };
    default:
      return undefined;
  }
}
