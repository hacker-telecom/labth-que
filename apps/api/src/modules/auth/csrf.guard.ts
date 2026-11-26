import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { AppException } from '../../common/errors/app.exception.js';
import type { AppConfig } from '../../config/env.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Protection contre la falsification de requêtes intersites (CSRF), par la
 * méthode « Fetch Metadata » recommandée par l'OWASP, complétée par le
 * contrôle de l'en-tête Origin. Pour toute requête qui modifie des données :
 *  - si le navigateur envoie Sec-Fetch-Site, elle doit valoir same-origin
 *    (ou none : saisie directe, extension) ;
 *  - sinon, si Origin est présent, il doit être l'origine du portail ;
 *  - sans aucun des deux (client non navigateur, donc sans cookie implicite),
 *    la requête est acceptée : le risque CSRF ne concerne que les navigateurs.
 * Les cookies SameSite=Lax forment une seconde barrière.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  private readonly allowedOrigins: Set<string>;

  constructor(config: ConfigService<AppConfig, true>) {
    this.allowedOrigins = new Set([
      config.get('APP_ORIGIN', { infer: true }),
      ...config.get('CORS_ORIGINS', { infer: true }),
    ]);
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(request.method)) return true;

    const site = request.headers['sec-fetch-site'];
    if (typeof site === 'string') {
      if (site === 'same-origin' || site === 'none') return true;
      throw this.reject();
    }
    const origin = request.headers.origin;
    if (typeof origin === 'string' && !this.allowedOrigins.has(origin)) {
      throw this.reject();
    }
    return true;
  }

  private reject() {
    return new AppException(
      HttpStatus.FORBIDDEN,
      'CROSS_SITE_REQUEST',
      'Requête refusée : elle ne provient pas du site Aube Nouvelle Archives.',
    );
  }
}
