import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { ACCOUNTS } from './support/accounts';
import { login } from './support/login';

const SCREENSHOTS = 'e2e/screenshots';

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  const blocking = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(blocking.map((v) => `${v.id} : ${v.help} (${v.nodes.map((n) => n.target).join(' | ')})`)).toEqual([]);
}

/** Ouvre le menu d'actions d'une ligne et choisit une action. */
async function rowAction(page: Page, rowLabel: string, action: string) {
  await page.getByRole('button', { name: new RegExp(`^Actions pour .*${rowLabel}$`) }).click();
  await page.getByRole('menuitem', { name: action }).click();
}

async function expectAnnounced(page: Page, text: string | RegExp) {
  await expect(page.locator('output')).toContainText(text);
}

test.describe.configure({ mode: 'serial' });

test.describe('Connexion et accès', () => {
  test('l’administration exige une connexion', async ({ page }) => {
    await page.goto('/admin/structure');
    await expect(page).toHaveURL('/connexion?suivant=%2Fadmin%2Fstructure');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Connexion');
    await expectAccessible(page);
  });

  test('un mauvais mot de passe affiche un message clair', async ({ page }) => {
    await page.goto('/connexion');
    await page.getByLabel('Adresse électronique').fill(ACCOUNTS.admin.email);
    await page.getByLabel('Mot de passe', { exact: true }).fill('pas-le-bon-mot-de-passe');
    await page.getByRole('button', { name: 'Se connecter' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'incorrect' })).toHaveText(
      'Adresse électronique ou mot de passe incorrect.',
    );
  });

  test('une redirection après connexion ne quitte jamais le site', async ({ page }) => {
    await login(page, ACCOUNTS.admin, '/admin');
    await page.goto('/connexion?suivant=//site-malveillant.example');
    await page.getByLabel('Adresse électronique').fill(ACCOUNTS.admin.email);
    await page.getByLabel('Mot de passe', { exact: true }).fill(ACCOUNTS.admin.password);
    await page.getByRole('button', { name: 'Se connecter' }).click();
    await expect(page).toHaveURL('/admin');
  });

  test('un étudiant n’a pas accès à l’administration', async ({ page }) => {
    await login(page, ACCOUNTS.student, '/admin/structure');
    await expect(page.getByRole('heading', { level: 1, name: 'Accès refusé' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Structure universitaire' })).toHaveCount(0);
  });
});

test.describe('Gestion de la structure universitaire', () => {
  test('parcours complet : création, publication, désactivation, suppression contrôlée', async ({ page }, info) => {
    await login(page, ACCOUNTS.admin, '/admin');
    await expect(page.getByText(`${ACCOUNTS.admin.firstName} ${ACCOUNTS.admin.lastName}`)).toBeVisible();
    await page.getByRole('link', { name: 'Structure universitaire' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Structure universitaire');
    await expect(page.getByText('Aucun établissement.')).toBeVisible();

    // Établissement
    await page.getByRole('button', { name: 'Ajouter un établissement' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Type').selectOption('FACULTE');
    await dialog.getByLabel('Nom', { exact: true }).fill('Faculté des sciences et techniques');
    await dialog.getByLabel(/^Sigle/).fill('FST');
    await dialog.getByRole('button', { name: 'Ajouter' }).click();
    await expectAnnounced(page, 'Établissement « Faculté des sciences et techniques » ajouté.');

    // Doublon : l'erreur s'affiche sous le champ concerné.
    await page.getByRole('button', { name: 'Ajouter un établissement' }).click();
    await dialog.getByLabel('Type').selectOption('ECOLE');
    await dialog.getByLabel('Nom', { exact: true }).fill('FACULTÉ DES SCIENCES ET TECHNIQUES');
    await dialog.getByRole('button', { name: 'Ajouter' }).click();
    await expect(dialog.getByText('Une faculté ou école porte déjà ce nom.')).toBeVisible();
    await expect(dialog.getByLabel('Nom', { exact: true })).toHaveAttribute('aria-invalid', 'true');
    await dialog.getByRole('button', { name: 'Annuler' }).click();

    // Filière
    await page.getByRole('button', { name: 'Ajouter une filière' }).click();
    await expect(dialog.getByLabel('Établissement')).toHaveValue(/.+/);
    await dialog.getByLabel('Nom de la filière').fill('Informatique');
    await dialog.getByLabel(/^Code/).fill('INFO');
    await dialog.getByRole('button', { name: 'Ajouter' }).click();
    await expectAnnounced(page, 'Filière « Informatique » ajoutée.');

    // Niveau et semestre
    await page.getByRole('tab', { name: 'Niveaux et semestres' }).click();
    await page.getByRole('button', { name: 'Ajouter un niveau' }).click();
    await dialog.getByLabel('Code').fill('L1');
    await dialog.getByLabel('Libellé').fill('Licence 1');
    await dialog.getByRole('button', { name: 'Ajouter' }).click();
    await expectAnnounced(page, 'Niveau « Licence 1 » ajouté.');
    await page.getByRole('button', { name: 'Ajouter un semestre' }).click();
    await dialog.getByLabel('Code').fill('S1');
    await dialog.getByLabel('Libellé').fill('Semestre 1');
    await dialog.getByRole('button', { name: 'Ajouter' }).click();
    await expectAnnounced(page, 'Semestre « Semestre 1 » ajouté.');

    // Matière et rattachement
    await page.getByRole('tab', { name: 'Matières' }).click();
    await page.getByRole('button', { name: 'Ajouter une matière' }).click();
    await dialog.getByLabel('Nom de la matière').fill('Algorithmique');
    await dialog.getByLabel(/^Code/).fill('INF101');
    await dialog.getByRole('button', { name: 'Ajouter' }).click();
    await expectAnnounced(page, 'Matière « Algorithmique » ajoutée.');
    await expect(page.getByText('Rattachée à aucune filière')).toBeVisible();
    await page.getByRole('button', { name: 'Rattacher à une filière' }).click();
    await dialog.getByLabel('Filière').selectOption({ label: 'Informatique' });
    await dialog.getByLabel('Semestre').selectOption({ label: 'Semestre 1 (S1)' });
    await dialog.getByRole('button', { name: 'Rattacher' }).click();
    await expectAnnounced(page, 'Matière rattachée.');
    await expect(page.getByText('Informatique, Semestre 1')).toBeVisible();
    await expectAccessible(page);
    await page.screenshot({ path: `${SCREENSHOTS}/${info.project.name}-structure.png`, fullPage: true });

    // Le site public reflète immédiatement la structure.
    await page.goto('/');
    const directory = page.getByRole('region', { name: 'Parcourir les filières' });
    await expect(directory.getByRole('heading', { name: 'Faculté des sciences et techniques' })).toBeVisible();
    await directory.getByRole('link', { name: /Informatique/ }).click();
    await expect(page).toHaveURL('/etablissements/faculte-des-sciences-et-techniques/informatique');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Informatique');
    await expect(page.getByRole('heading', { level: 2, name: 'Licence 1' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: 'Semestre 1' })).toBeVisible();
    await expect(page.getByText('Algorithmique')).toBeVisible();
    await expect(page).toHaveTitle('Informatique, Faculté des sciences et techniques | Aube Nouvelle Archives');
    await expectAccessible(page);
    await page.screenshot({ path: `${SCREENSHOTS}/${info.project.name}-filiere.png`, fullPage: true });

    // Désactiver la filière la retire du site, sans la supprimer.
    await page.goto('/admin/structure');
    await rowAction(page, 'Informatique', 'Désactiver');
    await expectAnnounced(page, /Filière « Informatique » désactivée/);
    await expect(page.getByText('Désactivée', { exact: true })).toBeVisible();
    await page.goto('/');
    await expect(page.getByRole('link', { name: /Informatique/ })).toHaveCount(0);
    // Page rendue en flux (pré-rendu partiel) : le statut 200 part avec la coquille statique,
    // avant que la filière soit lue. Next.js affiche alors la page 404 et interdit l'indexation.
    await page.goto('/etablissements/faculte-des-sciences-et-techniques/informatique');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cette page n’existe pas.');
    await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();

    // Suppression d'une matière : conséquences affichées avant confirmation.
    await page.goto('/admin/structure');
    await page.getByRole('tab', { name: 'Matières' }).click();
    await rowAction(page, 'Algorithmique', 'Supprimer…');
    await expect(dialog.getByRole('heading', { name: 'Supprimer la matière « Algorithmique » ?' })).toBeVisible();
    await expect(dialog.getByText('1 rattachement de matière sera supprimé.')).toBeVisible();
    await expectAccessible(page);
    await dialog.getByRole('button', { name: 'Supprimer définitivement' }).click();
    await expectAnnounced(page, 'Matière « Algorithmique » supprimée.');
    await expect(page.getByText('Aucune matière.')).toBeVisible();
  });

  test('la déconnexion ferme la session', async ({ page }) => {
    await login(page, ACCOUNTS.admin, '/admin');
    await page.getByRole('button', { name: 'Se déconnecter' }).click();
    await expect(page).toHaveURL('/connexion');
    await page.goto('/admin');
    await expect(page).toHaveURL('/connexion?suivant=%2Fadmin');
  });
});
