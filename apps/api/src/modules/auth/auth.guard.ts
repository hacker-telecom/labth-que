import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppException } from '../../common/errors/app.exception.js';
import { ErrorCode } from '../../common/errors/error-codes.js';
import type { Permission } from '../rbac/permissions.js';
import type { AuthenticatedRequest } from './auth.types.js';
import { AUTH_REQUIRED, REQUIRED_PERMISSIONS } from './decorators.js';
import { SessionService } from './session.service.js';

/**
 * Garde globale : identifie l'utilisateur à partir du cookie de session et
 * applique @RequireAuth / @RequirePermissions. Une route sans décorateur
 * reste publique.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const required = this.reflector.getAllAndOverride<Permission[] | undefined>(REQUIRED_PERMISSIONS, targets);
    const authRequired =
      required !== undefined || this.reflector.getAllAndOverride<boolean>(AUTH_REQUIRED, targets) === true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = (request.cookies as Record<string, string> | undefined)?.[this.sessions.cookieName];
    request.auth = token ? await this.sessions.resolve(token) : undefined;

    if (!authRequired) return true;
    if (!request.auth) {
      throw new AppException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHORIZED, 'Connectez-vous pour continuer.');
    }
    const missing = (required ?? []).filter((p) => !request.auth?.permissions.has(p));
    if (missing.length > 0) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        ErrorCode.FORBIDDEN,
        'Votre compte n’a pas les droits nécessaires pour cette action.',
      );
    }
    return true;
  }
}
