import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { and, eq } from 'drizzle-orm';
import { createDatabase, type Database } from '../database/client.js';
import { auditLogs, roles, userRoles, users } from '../database/schema/index.js';
import { hashPassword, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../modules/auth/password.js';

/**
 * Crée le premier compte administrateur (ou donne le rôle ADMIN à un compte
 * existant). À lancer sur le serveur, après les migrations et `db:seed:system`.
 *
 *   npm run admin:create -w @aube/api -- --email a@b.bf --first-name Awa --last-name Ouédraogo
 *
 * Mot de passe : variable AUBE_ADMIN_PASSWORD, sinon demandé sans écho.
 * Option --reset-password : remplace le mot de passe d'un compte existant.
 */
export interface CreateAdminInput {
  email: string;
  firstName: string;
  lastName: string;
  password: string;
  resetPassword?: boolean;
}

export function checkPassword(password: string, email: string): string | undefined {
  if (password.length < PASSWORD_MIN_LENGTH) return `le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères`;
  if (password.length > PASSWORD_MAX_LENGTH) return `le mot de passe dépasse ${PASSWORD_MAX_LENGTH} caractères`;
  if (password.toLowerCase().includes(email.split('@')[0].toLowerCase())) {
    return 'le mot de passe ne doit pas contenir l’adresse électronique';
  }
  return undefined;
}

export async function createAdmin(db: Database, input: CreateAdminInput): Promise<{ userId: string; created: boolean }> {
  const email = input.email.trim().toLowerCase();
  const problem = checkPassword(input.password, email);
  if (problem) throw new Error(problem);

  return db.transaction(async (tx) => {
    const [adminRole] = await tx.select({ id: roles.id }).from(roles).where(eq(roles.code, 'ADMIN'));
    if (!adminRole) throw new Error('rôle ADMIN absent : lancez d’abord `npm run db:seed:system`.');

    const [existing] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));
    let userId: string;
    let created = false;
    if (existing) {
      userId = existing.id;
      const update: Partial<typeof users.$inferInsert> = { status: 'ACTIVE', emailVerifiedAt: new Date() };
      if (input.resetPassword) update.passwordHash = await hashPassword(input.password);
      await tx.update(users).set(update).where(eq(users.id, userId));
    } else {
      const [user] = await tx
        .insert(users)
        .values({
          email,
          passwordHash: await hashPassword(input.password),
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          status: 'ACTIVE',
          emailVerifiedAt: new Date(),
        })
        .returning({ id: users.id });
      userId = user.id;
      created = true;
    }

    const [hasRole] = await tx
      .select({ userId: userRoles.userId })
      .from(userRoles)
      .where(and(eq(userRoles.userId, userId), eq(userRoles.roleId, adminRole.id)));
    if (!hasRole) await tx.insert(userRoles).values({ userId, roleId: adminRole.id });

    await tx.insert(auditLogs).values({
      actorId: null,
      action: created ? 'users.admin.create_cli' : 'users.admin.promote_cli',
      targetType: 'user',
      targetId: userId,
      after: { email, roles: ['ADMIN'], passwordReset: Boolean(input.resetPassword) },
    });
    return { userId, created };
  });
}

/** Saisie masquée sur un terminal. */
function promptHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    if (!stdin.isTTY) {
      reject(new Error('aucun terminal : fournissez AUBE_ADMIN_PASSWORD.'));
      return;
    }
    process.stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let value = '';
    const onData = (char: string) => {
      if (char === '\r' || char === '\n') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.off('data', onData);
        process.stdout.write('\n');
        resolve(value);
      } else if (char === '\u0003') {
        process.exit(130);
      } else if (char === '\u007f') {
        value = value.slice(0, -1);
      } else {
        value += char;
      }
    };
    stdin.on('data', onData);
  });
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  const { values } = parseArgs({
    options: {
      email: { type: 'string' },
      'first-name': { type: 'string' },
      'last-name': { type: 'string' },
      'reset-password': { type: 'boolean', default: false },
    },
  });
  const url = process.env.DATABASE_URL;
  if (!url || !values.email || !values['first-name'] || !values['last-name']) {
    console.error('Usage : DATABASE_URL=… admin:create -- --email … --first-name … --last-name … [--reset-password]');
    process.exit(1);
  }
  const { db, pool } = createDatabase(url, { max: 1 });
  try {
    let password = process.env.AUBE_ADMIN_PASSWORD;
    if (!password) {
      password = await promptHidden('Mot de passe : ');
      if ((await promptHidden('Confirmez le mot de passe : ')) !== password) throw new Error('les deux saisies diffèrent.');
    }
    const result = await createAdmin(db, {
      email: values.email,
      firstName: values['first-name'],
      lastName: values['last-name'],
      password,
      resetPassword: values['reset-password'],
    });
    console.log(result.created ? 'Compte administrateur créé.' : 'Rôle administrateur attribué au compte existant.');
  } catch (error) {
    console.error(`Échec : ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
