import { HttpException, HttpStatus } from '@nestjs/common';
import { ErrorCode } from './error-codes.js';

/**
 * Exception métier destinée à l'utilisateur : son message (en français) et
 * son code sont renvoyés tels quels. Toute autre HttpException reçoit le
 * message par défaut de son statut, pour ne jamais exposer un message interne
 * ou en anglais.
 */
export class AppException extends HttpException {
  constructor(
    status: number,
    /** Code de ErrorCode ou code métier stable (ex. INVALID_CREDENTIALS). */
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super({ code, message, details }, status);
  }
}

export interface ValidationIssue {
  path: string;
  message: string;
}

export class ValidationException extends AppException {
  constructor(issues: ValidationIssue[]) {
    super(
      HttpStatus.BAD_REQUEST,
      ErrorCode.VALIDATION_ERROR,
      'Les données envoyées sont invalides.',
      issues,
    );
  }
}
