import type { SchemaObject } from '@nestjs/swagger';
import { ErrorCode } from '../errors/error-codes.js';

/** Schéma OpenAPI du corps d'erreur commun (voir AllExceptionsFilter). */
export const ERROR_BODY_SCHEMA: SchemaObject = {
  type: 'object',
  required: ['statusCode', 'code', 'message'],
  properties: {
    statusCode: { type: 'integer', example: 404 },
    code: {
      type: 'string',
      description: 'Code stable, à utiliser par le client (les messages peuvent évoluer).',
      example: ErrorCode.NOT_FOUND,
    },
    message: { type: 'string', description: 'Message en français, affichable.', example: 'Ressource introuvable.' },
    details: { description: 'Précisions selon le code (champs invalides, contrainte, sondes…).' },
    requestId: { type: 'string', description: 'Référence de la requête dans les journaux.' },
  },
};

/** Réponses d'erreur possibles sur toutes les routes. */
export const GLOBAL_ERROR_RESPONSES = [
  { status: 429, description: 'Trop de requêtes.', schema: ERROR_BODY_SCHEMA },
  { status: 500, description: 'Erreur interne.', schema: ERROR_BODY_SCHEMA },
];
