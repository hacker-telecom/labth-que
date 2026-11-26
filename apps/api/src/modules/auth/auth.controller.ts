import { Body, Controller, type ExecutionContext, Get, HttpCode, HttpStatus, Inject, Logger, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { eq } from 'drizzle-orm';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { AppException } from '../../common/errors/app.exception.js';
import { ERROR_BODY_SCHEMA } from '../../common/http/openapi.js';
import { hashIp, userAgentOf } from '../../common/http/client.js';
import { openApiSchema } from '../../common/http/zod-openapi.js';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../database/client.js';
import { users } from '../../database/schema/index.js';
import { DATABASE } from '../../infra/database/database.module.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedUser } from './auth.types.js';
import { CurrentUser, RequireAuth } from './decorators.js';
import { getDecoyHash, hashPassword, needsRehash, PASSWORD_MAX_LENGTH, verifyPassword } from './password.js';
import { LoginAttemptsService } from './login-attempts.service.js';
import { SessionService } from './session.service.js';

/** Lue dans app.locals (posée par app.factory.ts depuis LOGIN_RATE_LIMIT_PER_IP). */
function loginRateLimitPerIp(context: ExecutionContext): number {
  return Number(context.switchToHttp().getRequest<Request>().app.locals.loginRateLimitPerIp ?? 100);
}

export const loginSchema = z.object({
  // Nettoyage AVANT validation : une espace collée en fin d'adresse est fréquente sur mobile.
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});

export const meSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  roles: z.array(z.string()),
  permissions: z.array(z.string()),
  teacherVerified: z.boolean(),
});
export type Me = z.infer<typeof meSchema>;

const INVALID_CREDENTIALS = 'Adresse électronique ou mot de passe incorrect.';

export function toMe(user: AuthenticatedUser): Me {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    roles: user.roles,
    permissions: [...user.permissions].sort(),
    teacherVerified: user.teacherVerified,
  };
}

@ApiTags('Authentification')
@Controller('auth')
export class AuthController {
  private readonly logger = new Logger('Authentification');
  private readonly ipSalt: string;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly attempts: LoginAttemptsService,
    config: ConfigService<AppConfig, true>,
  ) {
    this.ipSalt = config.get('IP_HASH_SALT', { infer: true });
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  // Limite large par IP (NAT du campus) ; la limite fine est par compte (LoginAttemptsService).
  @Throttle({ default: { limit: loginRateLimitPerIp, ttl: 15 * 60_000 } })
  @ApiOperation({ summary: 'Ouvre une session (cookie httpOnly).' })
  @ApiOkResponse({ schema: openApiSchema(meSchema) })
  async login(
    @Body({ schema: loginSchema }) body: z.infer<typeof loginSchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Me> {
    const ipHash = hashIp(req.ip, this.ipSalt);
    const wait = await this.attempts.retryAfter(body.email, ipHash);
    if (wait > 0) {
      res.setHeader('Retry-After', String(wait));
      throw new AppException(
        HttpStatus.TOO_MANY_REQUESTS,
        'TOO_MANY_ATTEMPTS',
        `Trop d’essais infructueux pour ce compte. Réessayez dans ${Math.ceil(wait / 60)} minute(s).`,
      );
    }

    const [user] = await this.db
      .select({ id: users.id, passwordHash: users.passwordHash, status: users.status })
      .from(users)
      .where(eq(users.email, body.email))
      .limit(1);

    // Même travail, que le compte existe ou non (pas d'indice par le temps de réponse).
    const valid = await verifyPassword(body.password, user?.passwordHash ?? (await getDecoyHash()));
    if (!user || !valid) {
      await this.attempts.recordFailure(body.email, ipHash);
      this.logger.warn('Échec de connexion');
      throw new AppException(HttpStatus.UNAUTHORIZED, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS);
    }
    if (user.status === 'PENDING_EMAIL') {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'EMAIL_NOT_VERIFIED',
        'Confirmez d’abord votre adresse électronique, avec le lien reçu par courriel.',
      );
    }
    if (user.status !== 'ACTIVE') {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'ACCOUNT_SUSPENDED',
        'Ce compte est suspendu. Contactez l’administration de la bibliothèque.',
      );
    }

    await this.attempts.reset(body.email, ipHash);

    // Paramètres de hachage renforcés depuis l'inscription : mise à niveau transparente.
    const update: Partial<typeof users.$inferInsert> = { lastLoginAt: new Date() };
    if (needsRehash(user.passwordHash)) update.passwordHash = await hashPassword(body.password);
    await this.db.update(users).set(update).where(eq(users.id, user.id));

    const { sessionId, token } = await this.sessions.create(
      user.id,
      { userAgent: userAgentOf(req), ipHash },
      res,
    );
    await this.audit.record({ actorId: user.id, action: 'auth.login', targetType: 'session', targetId: sessionId }, req);

    // Relecture complète (rôles et permissions) par le même chemin que les requêtes suivantes.
    const authenticated = await this.sessions.resolve(token);
    if (!authenticated) throw new Error('Session créée mais introuvable');
    return toMe(authenticated);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Ferme la session courante.' })
  @ApiNoContentResponse()
  async logout(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    if (user) {
      await this.sessions.revoke(user.sessionId);
      await this.audit.record({ actorId: user.id, action: 'auth.logout', targetType: 'session', targetId: user.sessionId }, req);
    }
    this.sessions.clearCookie(res);
  }

  @Get('me')
  @RequireAuth()
  @ApiOperation({ summary: 'Utilisateur connecté, avec ses rôles et permissions.' })
  @ApiOkResponse({ schema: openApiSchema(meSchema) })
  @ApiUnauthorizedResponse({ schema: ERROR_BODY_SCHEMA, description: 'Aucune session valide.' })
  me(@CurrentUser() user: AuthenticatedUser): Me {
    return toMe(user);
  }
}
