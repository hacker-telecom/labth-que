import { fileURLToPath } from 'node:url';
import { inArray, like, or } from 'drizzle-orm';
import { createDatabase, type Database } from '../client.js';
import {
  academicLevels,
  faculties,
  programs,
  semesters,
  subjectOfferings,
  subjects,
} from '../schema/index.js';

/**
 * DONNÉES DE DÉMONSTRATION — NE REPRÉSENTENT PAS L'UNIVERSITÉ AUBE NOUVELLE.
 *
 * Chaque élément est marqué « [DÉMO] » dans son libellé et « demo- » / « DEMO- »
 * dans son identifiant, pour être reconnaissable à l'écran et supprimable par
 * `npm run db:seed:demo -- --remove`. La vraie structure universitaire est
 * saisie par l'administration depuis le tableau de bord.
 * Ce script refuse de s'exécuter si NODE_ENV=production.
 */
export const DEMO_TAG = '[DÉMO]';

/** Charge la démo. Renvoie false si elle est déjà présente (rien n'est modifié). */
export async function seedDemo(db: Database): Promise<boolean> {
  return db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: faculties.id })
      .from(faculties)
      .where(like(faculties.slug, 'demo-%'))
      .limit(1);
    if (existing.length > 0) return false;

    const [fac1, fac2] = await tx
      .insert(faculties)
      .values([
        {
          kind: 'FACULTE',
          name: `${DEMO_TAG} Faculté des sciences (exemple)`,
          shortName: 'DEMO-FS',
          slug: 'demo-faculte-sciences',
          sortOrder: 1,
        },
        {
          kind: 'ECOLE',
          name: `${DEMO_TAG} École de gestion (exemple)`,
          shortName: 'DEMO-EG',
          slug: 'demo-ecole-gestion',
          sortOrder: 2,
        },
      ])
      .returning();

    const [progInfo, progMath, progGestion] = await tx
      .insert(programs)
      .values([
        { facultyId: fac1.id, name: `${DEMO_TAG} Informatique`, code: 'DEMO-INF', slug: 'demo-informatique' },
        { facultyId: fac1.id, name: `${DEMO_TAG} Mathématiques`, code: 'DEMO-MAT', slug: 'demo-mathematiques' },
        { facultyId: fac2.id, name: `${DEMO_TAG} Gestion`, code: 'DEMO-GES', slug: 'demo-gestion' },
      ])
      .returning();

    const levels = await tx
      .insert(academicLevels)
      .values([
        { code: 'DEMO-L1', label: `${DEMO_TAG} Licence 1`, cycle: 'Licence', sortOrder: 1 },
        { code: 'DEMO-L2', label: `${DEMO_TAG} Licence 2`, cycle: 'Licence', sortOrder: 2 },
      ])
      .returning();

    const [s1, s2, s3] = await tx
      .insert(semesters)
      .values([
        { levelId: levels[0].id, code: 'DEMO-S1', label: `${DEMO_TAG} Semestre 1`, sortOrder: 1 },
        { levelId: levels[0].id, code: 'DEMO-S2', label: `${DEMO_TAG} Semestre 2`, sortOrder: 2 },
        { levelId: levels[1].id, code: 'DEMO-S3', label: `${DEMO_TAG} Semestre 3`, sortOrder: 3 },
      ])
      .returning();

    const [analyse, algo, compta, proba] = await tx
      .insert(subjects)
      .values([
        { name: `${DEMO_TAG} Analyse 1`, code: 'DEMO-ANA1', slug: 'demo-analyse-1' },
        { name: `${DEMO_TAG} Algorithmique`, code: 'DEMO-ALGO', slug: 'demo-algorithmique' },
        { name: `${DEMO_TAG} Comptabilité générale`, code: 'DEMO-CPT', slug: 'demo-comptabilite-generale' },
        { name: `${DEMO_TAG} Probabilités`, code: 'DEMO-PROBA', slug: 'demo-probabilites' },
      ])
      .returning();

    await tx.insert(subjectOfferings).values([
      // Tronc commun : Analyse 1 enseignée en Informatique et en Mathématiques au S1.
      { subjectId: analyse.id, programId: progInfo.id, semesterId: s1.id },
      { subjectId: analyse.id, programId: progMath.id, semesterId: s1.id },
      { subjectId: algo.id, programId: progInfo.id, semesterId: s2.id },
      { subjectId: proba.id, programId: progMath.id, semesterId: s3.id },
      { subjectId: compta.id, programId: progGestion.id, semesterId: s1.id },
    ]);
    return true;
  });
}

/** Supprime toutes les données de démonstration. Échoue si des données réelles en dépendent. */
export async function removeDemo(db: Database): Promise<void> {
  await db.transaction(async (tx) => {
    const demoSubjects = tx
      .select({ id: subjects.id })
      .from(subjects)
      .where(like(subjects.slug, 'demo-%'));
    const demoPrograms = tx
      .select({ id: programs.id })
      .from(programs)
      .where(like(programs.slug, 'demo-%'));
    await tx
      .delete(subjectOfferings)
      .where(
        or(
          inArray(subjectOfferings.subjectId, demoSubjects),
          inArray(subjectOfferings.programId, demoPrograms),
        ),
      );
    await tx.delete(subjects).where(like(subjects.slug, 'demo-%'));
    await tx.delete(programs).where(like(programs.slug, 'demo-%'));
    await tx.delete(faculties).where(like(faculties.slug, 'demo-%'));
    await tx.delete(semesters).where(like(semesters.code, 'DEMO-%'));
    await tx.delete(academicLevels).where(like(academicLevels.code, 'DEMO-%'));
  });
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  if (process.env.NODE_ENV === 'production') {
    console.error('Refusé : les données de démonstration ne sont jamais chargées en production.');
    process.exit(1);
  }
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL est requis.');
    process.exit(1);
  }
  const remove = process.argv.includes('--remove');
  const { db, pool } = createDatabase(url, { max: 1 });
  try {
    if (remove) {
      await removeDemo(db);
      console.log('Données de démonstration supprimées.');
    } else {
      const created = await seedDemo(db);
      console.log(
        created
          ? 'Données de démonstration chargées (toutes marquées [DÉMO]).'
          : 'Données de démonstration déjà présentes : rien à faire.',
      );
    }
  } catch (error) {
    console.error('Échec :', error);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
