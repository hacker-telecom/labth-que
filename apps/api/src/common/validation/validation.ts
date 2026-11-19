import { StandardSchemaValidationPipe } from '@nestjs/common';
import { z } from 'zod';
import { ValidationException, type ValidationIssue } from '../errors/app.exception.js';

// Messages de validation Zod en français, pour toute l'application.
z.config(z.locales.fr());

type IssuePath = ReadonlyArray<PropertyKey | { key: PropertyKey }> | undefined;

function formatPath(path: IssuePath): string {
  if (!path) return '';
  return path
    .map((segment) =>
      typeof segment === 'object' ? String(segment.key) : String(segment),
    )
    .join('.');
}

/**
 * Validation des paramètres de route décrits par un schéma Zod :
 * `@Body({ schema })`, `@Query({ schema })`, `@Param('id', { schema })`.
 * Les erreurs sont renvoyées sous la forme { path, message }.
 */
export function createValidationPipe(): StandardSchemaValidationPipe {
  return new StandardSchemaValidationPipe({
    transform: true,
    exceptionFactory: (issues) =>
      new ValidationException(
        issues.map(
          (issue): ValidationIssue => ({
            path: formatPath(issue.path as IssuePath),
            message: issue.message,
          }),
        ),
      ),
  });
}
