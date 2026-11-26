import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Hachage des mots de passe : Argon2id, implémentation native de Node.js 24
 * (`crypto.argon2`), sans module natif à compiler.
 *
 * Paramètres : recommandation OWASP pour Argon2id (19 Mio, 2 passes,
 * parallélisme 1). Stockage au format PHC standard
 * (`$argon2id$v=19$m=19456,t=2,p=1$<sel>$<empreinte>`), lisible par toute
 * bibliothèque Argon2 : on peut changer d'implémentation sans réinitialiser
 * les mots de passe.
 */
export const ARGON2_PARAMS = { memory: 19_456, passes: 2, parallelism: 1, tagLength: 32 } as const;
const SALT_BYTES = 16;

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 256;

interface PhcHash {
  memory: number;
  passes: number;
  parallelism: number;
  salt: Buffer;
  hash: Buffer;
}

function derive(password: string, salt: Buffer, params: Omit<PhcHash, 'salt' | 'hash'>, tagLength: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2(
      'argon2id',
      {
        message: Buffer.from(password.normalize('NFC'), 'utf8'),
        nonce: salt,
        memory: params.memory,
        passes: params.passes,
        parallelism: params.parallelism,
        tagLength,
      },
      (error, derived) => (error ? reject(error) : resolve(derived)),
    );
  });
}

const b64 = (buffer: Buffer) => buffer.toString('base64').replace(/=+$/, '');

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const hash = await derive(password, salt, ARGON2_PARAMS, ARGON2_PARAMS.tagLength);
  const { memory, passes, parallelism } = ARGON2_PARAMS;
  return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${b64(salt)}$${b64(hash)}`;
}

function parsePhc(encoded: string): PhcHash | undefined {
  const match = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/.exec(encoded);
  if (!match) return undefined;
  return {
    memory: Number(match[1]),
    passes: Number(match[2]),
    parallelism: Number(match[3]),
    salt: Buffer.from(match[4], 'base64'),
    hash: Buffer.from(match[5], 'base64'),
  };
}

/** Vérifie un mot de passe en temps constant. Un hachage illisible ne correspond à rien. */
export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  const parsed = parsePhc(encoded);
  if (!parsed) return false;
  const candidate = await derive(password, parsed.salt, parsed, parsed.hash.length);
  return candidate.length === parsed.hash.length && timingSafeEqual(candidate, parsed.hash);
}

/** Vrai si le hachage a été produit avec des paramètres plus faibles que les actuels. */
export function needsRehash(encoded: string): boolean {
  const parsed = parsePhc(encoded);
  return (
    !parsed ||
    parsed.memory < ARGON2_PARAMS.memory ||
    parsed.passes < ARGON2_PARAMS.passes ||
    parsed.hash.length < ARGON2_PARAMS.tagLength
  );
}

/**
 * Hachage de référence utilisé quand l'adresse saisie ne correspond à aucun
 * compte : la vérification prend alors le même temps, ce qui empêche de
 * deviner quelles adresses sont inscrites en mesurant les temps de réponse.
 */
let decoyHash: Promise<string> | undefined;
export function getDecoyHash(): Promise<string> {
  decoyHash ??= hashPassword(randomBytes(24).toString('hex'));
  return decoyHash;
}
