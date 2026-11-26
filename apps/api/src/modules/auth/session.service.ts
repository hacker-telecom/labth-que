import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import type { CookieOptions, Response } from 'express';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../database/client.js';
import {
  permissions,
  rolePermissions,
  roles,
  sessions,
  userRoles,
  users,
} from '../../database/schema/index.js';
import { DATABASE } from '../../infra/database/database.module.js';
import type { AuthenticatedUser } from './auth.types.js';

const DAY_MS = 86_400_000;
/** On ne réécrit `last_seen_at` qu'au plus toutes les 5 minutes. */
const TOUCH_INTERVAL_MS = 5 * 60_000;

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

/**
 * Sessions côté serveur. Le navigateur ne détient qu'un jeton aléatoire de
 * 256 bits dans un cookie httpOnly ; la base n'en conserve que l'empreinte
 * SHA-256 (une fuite de la table ne permet pas d'usurper une session).
 * Une session expire après SESSION_IDLE_DAYS d'inactivité, et au plus tard
 * SESSION_MAX_DAYS après sa création ; elle est révocable immédiatement.
 */
@Injectable()
export class SessionService {
  readonly cookieName: string;
  private readonly secure: boolean;
  private readonly idleMs: number;
  private readonly maxMs: number;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    config: ConfigService<AppConfig, true>,
  ) {
    this.secure = config.get('SECURE_COOKIES', { infer: true });
    // Préfixe __Host- : cookie limité à l'hôte exact, en HTTPS, sur tout le site.
    this.cookieName = this.secure ? '__Host-aube_session' : 'aube_session';
    this.idleMs = config.get('SESSION_IDLE_DAYS', { infer: true }) * DAY_MS;
    this.maxMs = config.get('SESSION_MAX_DAYS', { infer: true }) * DAY_MS;
  }

  private cookieOptions(): CookieOptions {
    return { httpOnly: true, secure: this.secure, sameSite: 'lax', path: '/' };
  }

  async create(
    userId: string,
    meta: { userAgent: string | null; ipHash: string | null },
    res: Response,
  ): Promise<{ sessionId: string; token: string }> {
    const token = randomBytes(32).toString('base64url');
    const [session] = await this.db
      .insert(sessions)
      .values({
        userId,
        tokenHash: sha256(token),
        userAgent: meta.userAgent,
        ipHash: meta.ipHash,
        expiresAt: new Date(Date.now() + this.maxMs),
      })
      .returning({ id: sessions.id });
    res.cookie(this.cookieName, token, { ...this.cookieOptions(), maxAge: this.maxMs });
    return { sessionId: session.id, token };
  }

  clearCookie(res: Response): void {
    res.clearCookie(this.cookieName, this.cookieOptions());
  }

  async revoke(sessionId: string): Promise<void> {
    await this.db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)));
  }

  /** Révoque toutes les sessions d'un utilisateur (compte suspendu, mot de passe changé). */
  async revokeAllForUser(userId: string): Promise<void> {
    await this.db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
  }

  /**
   * Retrouve l'utilisateur d'un jeton de session valide, avec ses rôles et
   * permissions. Retourne undefined si le jeton est inconnu, révoqué,
   * expiré, inactif depuis trop longtemps, ou si le compte n'est plus actif.
   */
  async resolve(token: string | undefined): Promise<AuthenticatedUser | undefined> {
    if (!token || token.length > 100) return undefined;
    const now = new Date();
    const [row] = await this.db
      .select({
        sessionId: sessions.id,
        lastSeenAt: sessions.lastSeenAt,
        user: {
          id: users.id,
          email: users.email,
          firstName: users.firstName,
          lastName: users.lastName,
          status: users.status,
          teacherVerifiedAt: users.teacherVerifiedAt,
        },
      })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(
        and(
          eq(sessions.tokenHash, sha256(token)),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, now),
          gt(sessions.lastSeenAt, new Date(now.getTime() - this.idleMs)),
        ),
      )
      .limit(1);
    if (!row || row.user.status !== 'ACTIVE') return undefined;

    if (now.getTime() - row.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
      await this.db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, row.sessionId));
    }

    const grants = await this.db
      .select({ role: roles.code, permission: permissions.code })
      .from(userRoles)
      .innerJoin(roles, eq(roles.id, userRoles.roleId))
      .leftJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
      .leftJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
      .where(eq(userRoles.userId, row.user.id));

    return {
      id: row.user.id,
      email: row.user.email,
      firstName: row.user.firstName,
      lastName: row.user.lastName,
      roles: [...new Set(grants.map((g) => g.role))].sort(),
      permissions: new Set(grants.map((g) => g.permission).filter((p): p is string => p !== null)),
      teacherVerified: row.user.teacherVerifiedAt !== null,
      sessionId: row.sessionId,
    };
  }

  /** Purge des sessions expirées ou révoquées depuis plus de 30 jours. */
  async purgeExpired(): Promise<number> {
    const result = await this.db
      .delete(sessions)
      .where(sql`${sessions.expiresAt} < now() - interval '30 days' OR ${sessions.revokedAt} < now() - interval '30 days'`);
    return result.rowCount ?? 0;
  }
}
