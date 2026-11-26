import { createHmac } from 'node:crypto';
import type { Request } from 'express';

/**
 * Empreinte de l'adresse IP du client (HMAC-SHA256 avec un sel secret).
 * Permet de relier des événements entre eux (abus, signalements) sans
 * conserver l'adresse en clair.
 */
export function hashIp(ip: string | undefined, salt: string): string | null {
  if (!ip) return null;
  return createHmac('sha256', salt).update(ip).digest('hex');
}

export function userAgentOf(req: Request): string | null {
  const ua = req.headers['user-agent'];
  return typeof ua === 'string' ? ua.slice(0, 500) : null;
}

export function requestIdOf(req: Request): string | null {
  const id = (req as Request & { id?: unknown }).id;
  return typeof id === 'string' ? id.slice(0, 64) : null;
}
