import { fileURLToPath } from 'node:url';
import { and, eq, inArray, notInArray } from 'drizzle-orm';
import { createDatabase, type Database } from '../client.js';
import { permissions, rolePermissions, roles } from '../schema/index.js';
import {
  PERMISSIONS,
  SYSTEM_ROLE_PERMISSIONS,
  SYSTEM_ROLES,
} from '../../modules/rbac/permissions.js';

/**
 * Données SYSTÈME (pas de démonstration) : rôles et permissions de la
 * plateforme. Idempotent : à exécuter à chaque déploiement.
 * Les rôles système retrouvent exactement les permissions définies dans le
 * code ; les rôles personnalisés créés par l'administration ne sont pas
 * touchés.
 */
export async function seedSystem(db: Database): Promise<void> {
  await db.transaction(async (tx) => {
    for (const [code, label] of Object.entries(PERMISSIONS)) {
      await tx
        .insert(permissions)
        .values({ code, label })
        .onConflictDoUpdate({ target: permissions.code, set: { label } });
    }

    for (const [code, label] of Object.entries(SYSTEM_ROLES)) {
      await tx
        .insert(roles)
        .values({ code, label, isSystem: true })
        .onConflictDoUpdate({
          target: roles.code,
          set: { label, isSystem: true },
        });
    }

    const allPermissions = await tx.select().from(permissions);
    const permissionIdByCode = new Map(
      allPermissions.map((p) => [p.code, p.id]),
    );

    for (const [roleCode, permissionCodes] of Object.entries(
      SYSTEM_ROLE_PERMISSIONS,
    )) {
      const [role] = await tx
        .select({ id: roles.id })
        .from(roles)
        .where(eq(roles.code, roleCode));
      const wanted = permissionCodes.map((code) => {
        const id = permissionIdByCode.get(code);
        if (!id) throw new Error(`Permission inconnue : ${code}`);
        return id;
      });

      await tx
        .delete(rolePermissions)
        .where(
          and(
            eq(rolePermissions.roleId, role.id),
            notInArray(rolePermissions.permissionId, wanted),
          ),
        );
      await tx
        .insert(rolePermissions)
        .values(wanted.map((permissionId) => ({ roleId: role.id, permissionId })))
        .onConflictDoNothing();
    }

    // Permissions retirées du code : supprimées si aucun rôle ne les utilise plus.
    const known = Object.keys(PERMISSIONS);
    const obsolete = await tx
      .select({ id: permissions.id })
      .from(permissions)
      .where(notInArray(permissions.code, known));
    if (obsolete.length > 0) {
      await tx.delete(rolePermissions).where(
        inArray(
          rolePermissions.permissionId,
          obsolete.map((p) => p.id),
        ),
      );
      await tx.delete(permissions).where(notInArray(permissions.code, known));
    }
  });
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL est requis.');
    process.exit(1);
  }
  const { db, pool } = createDatabase(url, { max: 1 });
  try {
    await seedSystem(db);
    console.log('Rôles et permissions synchronisés.');
  } catch (error) {
    console.error('Échec :', error);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
