import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Permission } from '../rbac/permissions.js';
import type { AuthenticatedRequest, AuthenticatedUser } from './auth.types.js';

export const AUTH_REQUIRED = 'aube:auth-required';
export const REQUIRED_PERMISSIONS = 'aube:required-permissions';

/** La route exige une session valide (401 sinon). */
export const RequireAuth = () => SetMetadata(AUTH_REQUIRED, true);

/**
 * La route exige une session valide ET toutes les permissions listées
 * (401 sans session, 403 sans permission). Vérifié côté serveur, toujours.
 */
export const RequirePermissions = (...required: Permission[]) =>
  SetMetadata(REQUIRED_PERMISSIONS, required);

/** Utilisateur connecté (défini uniquement sur les routes protégées). */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser | undefined =>
    ctx.switchToHttp().getRequest<AuthenticatedRequest>().auth,
);
