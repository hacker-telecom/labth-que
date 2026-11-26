import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { ACCOUNTS } from './support/accounts';
import { collectErrors, expectAccessible, expectNoHorizontalOverflow } from './support/checks';
import { LIBRARY, type Library, prepareLibrary } from './support/library';
import { login } from './support/login';

const SCREENSHOTS = 'e2e/screenshots';
const fixtures = path.join(__dirname, '..', '..', 'api', 'test', 'fixtures');

let lib: Library;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  // Bibliothèque déposée par l'API réelle ; le worker l'analyse, en extrait le texte et la publie.
  lib = await prepareLibrary();
});

/** La première page du PDF est dessinée et sa couche de texte est en place. */
async function expectPdfRendered(page: Page, text?: string | RegExp) {
  const firstPage = page.getByRole('figure', { name: /^Page 1 sur \d+$/ });
  await expect(firstPage).toBeVisible();
  await expect
    .poll(() => firstPage.locator('canvas').evaluate((c: HTMLCanvasElement) => c.width), { timeout: 20_000 })
    .toBeGreaterThan(0);
  if (text) await expect(firstPage.locator('.textLayer')).toContainText(text, { timeout: 20_000 });
}

test.describe('Consultation publique', () => {
  test('recherche par le contenu, extrait surligné, filtre par filière', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await page.getByRole('searchbox', { name: 'Mots-clés' }).first().fill('entropie');
    await page.getByRole('button', { name: 'Rechercher' }).first().click();
    await expect(page).toHaveURL('/recherche?q=entropie');
    await expect(page.getByRole('heading', { level: 2 })).toHaveText('1 sujet trouvé pour « entropie »');
    await expect(page.getByRole('link', { name: LIBRARY.documents.thermo })).toBeVisible();
    await expect(page.locator('mark')).toHaveText(['entropie']);

    // Le texte lu par OCR dans un PDF scanné est cherchable.
    await page.goto('/recherche?q=sol%C3%A9no%C3%AFde');
    await expect(page.getByRole('link', { name: LIBRARY.documents.electro })).toBeVisible();

    // Tronc commun : la thermodynamique apparaît en Chimie, l'électromagnétisme non.
    await page.goto('/recherche');
    await page.getByLabel('Filière').selectOption({ label: 'Chimie' });
    await page.getByRole('button', { name: 'Rechercher' }).first().click();
    await expect(page.getByRole('link', { name: LIBRARY.documents.thermo })).toBeVisible();
    await expect(page.getByRole('link', { name: LIBRARY.documents.electro })).toHaveCount(0);

    await page.goto('/recherche?q=xylophone');
    await expect(page.getByRole('heading', { level: 2 })).toHaveText('Aucun sujet trouvé');
    await expect(page.getByRole('link', { name: 'Voir tous les sujets publiés' })).toBeVisible();

    await page.goto('/recherche?q=entropie');
    await expectAccessible(page);
    await page.screenshot({ path: `${SCREENSHOTS}/bureau-recherche.png`, fullPage: true });
    expect(errors).toEqual([]);
  });

  test('page d’un sujet PDF : fiche, visionneuse avec texte sélectionnable, téléchargement compté', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/recherche?q=entropie');
    await page.getByRole('link', { name: LIBRARY.documents.thermo }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(LIBRARY.documents.thermo);
    await expect(page).toHaveTitle(`${LIBRARY.documents.thermo} (2024-2025) | Aube Nouvelle Archives`);
    await expect(page.getByText('Chimie, Physique', { exact: true })).toBeVisible();
    await expect(page.locator('dd').filter({ hasText: 'Dr Ouattara' })).toBeVisible();
    await expectPdfRendered(page, /entropie/);

    const download = page.getByRole('link', { name: 'Télécharger' });
    const href = await download.getAttribute('href');
    expect(href).toBe(`/api/documents/${lib.documents.thermo}/file?download=1`);
    const response = await page.request.get(href as string);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-disposition']).toMatch(/^attachment;/);
    await page.reload();
    await expect(page.getByText('Téléchargé 1 fois')).toBeVisible();

    await expectAccessible(page);
    await page.screenshot({ path: `${SCREENSHOTS}/bureau-sujet.png`, fullPage: true });
    expect(errors).toEqual([]);
  });

  test('un DOCX s’affiche converti en PDF, avec l’original téléchargeable ; une photo s’affiche telle quelle', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto(`/sujets/${lib.documents.compta}`);
    await expectPdfRendered(page, /bilan/i);
    await expect(page.getByRole('link', { name: 'Fichier Word d’origine' })).toHaveAttribute(
      'href',
      `/api/documents/${lib.documents.compta}/file?variant=original&download=1`,
    );

    await page.goto(`/sujets/${lib.documents.proba}`);
    const image = page.getByRole('img', { name: `Sujet : ${LIBRARY.documents.proba}` });
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });

  test('sur mobile, la fiche et la visionneuse tiennent dans l’écran', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/sujets/${lib.documents.electro}`);
    await expectPdfRendered(page, /magnétique/);
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: `${SCREENSHOTS}/mobile-sujet.png`, fullPage: true });
  });

  test('depuis une filière, chaque matière mène à ses sujets', async ({ page }) => {
    await page.goto('/etablissements/faculte-des-sciences-et-techniques-essai/physique');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Physique');
    await page.getByRole('link', { name: 'Électromagnétisme' }).click();
    await expect(page.getByText('Matière : Électromagnétisme')).toBeVisible();
    await expect(page.getByRole('heading', { level: 2 })).toHaveText('1 sujet trouvé');
    await expect(page.getByRole('link', { name: LIBRARY.documents.electro })).toBeVisible();
  });

  test('un sujet inexistant ou non publié renvoie la page introuvable', async ({ page }) => {
    await page.goto('/sujets/01a20000-0000-7000-8000-000000000000');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cette page n’existe pas.');
    // Rendu en flux : la réponse est déjà partie en 200, la page est exclue des moteurs de recherche.
    await expect(page.locator('head meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await page.goto('/sujets/pas-un-identifiant');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cette page n’existe pas.');
  });

  test('un visiteur signale une erreur sans compte', async ({ page }) => {
    await page.goto(`/sujets/${lib.documents.thermo}`);
    await page.getByRole('button', { name: 'Signaler un problème' }).click();
    const dialog = page.getByRole('dialog', { name: 'Signaler un problème' });
    await dialog.getByLabel('Problème constaté').selectOption('ERREUR_METADONNEES');
    await dialog.getByLabel(/^Précisions/).fill('L’épreuve date de 2023-2024.');
    await dialog.getByRole('button', { name: 'Envoyer le signalement' }).click();
    await expect(dialog.getByText('Merci, votre signalement a été envoyé.')).toBeVisible();
  });
});

test.describe('Administration de la bibliothèque', () => {
  test('un étudiant n’a pas accès au dépôt', async ({ page }) => {
    await login(page, ACCOUNTS.student, '/admin/documents');
    await expect(page.getByRole('heading', { level: 1, name: 'Accès refusé' })).toBeVisible();
  });

  test('déposer un sujet : classement en cascade, traitement suivi en direct, publication', async ({ page }) => {
    const errors = collectErrors(page);
    await login(page, ACCOUNTS.admin, '/admin/documents');
    await page.getByRole('link', { name: 'Déposer un sujet' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Déposer un sujet');

    // Un PDF jamais déposé : le sujet d'essai suivi d'un commentaire PDF (empreinte différente).
    const pdf = Buffer.concat([readFileSync(path.join(fixtures, 'sujet-texte.pdf')), Buffer.from('\n% depot e2e\n')]);
    const form = page.locator('form', { has: page.getByLabel('Fichier du sujet') });
    await form.getByLabel('Fichier du sujet').setInputFiles({ name: 'examen-2023.pdf', mimeType: 'application/pdf', buffer: pdf });
    // Seules les matières de la filière et du semestre choisis sont proposées.
    await form.getByLabel('Filière').selectOption({ label: 'Chimie' });
    await form.getByLabel('Semestre').selectOption({ label: 'Licence 2, Semestre 3' });
    await expect(form.getByLabel('Matière', { exact: true }).locator('option')).toHaveText(['Choisir une matière', 'Thermodynamique']);
    await form.getByLabel('Matière', { exact: true }).selectOption({ label: 'Thermodynamique' });
    await form.getByLabel('Type d’épreuve').selectOption('RATTRAPAGE');
    await expect(form.getByLabel('Titre')).toHaveValue('Rattrapage de Thermodynamique');
    await form.getByLabel('Titre').fill('Rattrapage de thermodynamique 2023');
    await form.getByLabel('Année universitaire').selectOption('2023-2024');
    await form.getByLabel(/^Durée en minutes/).fill('90');
    await expectAccessible(page);
    await form.getByRole('button', { name: 'Déposer le sujet' }).click();

    await expect(page).toHaveURL(/\/admin\/documents\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rattrapage de thermodynamique 2023');
    // La fiche se met à jour seule jusqu'à la publication.
    await expect(page.getByRole('link', { name: 'Voir la page publique' })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText('Texte extrait, 1 page')).toBeVisible();
    await expect(page.getByText('Non analysé : antivirus non configuré sur ce serveur')).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOTS}/bureau-admin-sujet.png`, fullPage: true });

    await page.goto('/recherche?q=rattrapage+thermodynamique');
    await expect(page.getByRole('link', { name: 'Rattrapage de thermodynamique 2023' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('un fichier déjà présent est signalé comme doublon', async ({ page }) => {
    await login(page, ACCOUNTS.admin, '/admin/documents/nouveau');
    const form = page.locator('form', { has: page.getByLabel('Fichier du sujet') });
    await form.getByLabel('Fichier du sujet').setInputFiles(path.join(fixtures, 'td-photo.png'));
    await form.getByLabel('Filière').selectOption({ label: 'Physique' });
    await form.getByLabel('Semestre').selectOption({ label: 'Licence 2, Semestre 3' });
    await form.getByLabel('Matière', { exact: true }).selectOption({ label: 'Probabilités' });
    await form.getByLabel('Année universitaire').selectOption('2022-2023');
    await form.getByRole('button', { name: 'Déposer le sujet' }).click();
    const alert = page.getByRole('alert').filter({ hasText: 'Ce fichier a déjà été déposé.' });
    await expect(alert).toBeVisible();
    await expect(alert.getByRole('link', { name: LIBRARY.documents.proba })).toBeVisible();
    await expect(page).toHaveURL('/admin/documents/nouveau');
  });

  test('corriger les informations, archiver puis restaurer', async ({ page }) => {
    await login(page, ACCOUNTS.admin, `/admin/documents/${lib.documents.thermo}`);
    await page.getByRole('button', { name: 'Modifier les informations' }).click();
    const dialog = page.getByRole('dialog', { name: 'Modifier les informations' });
    await dialog.getByLabel('Année universitaire').selectOption('2023-2024');
    await dialog.getByLabel(/^Mots-clés/).fill('Entropie, Carnot');
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('entropie, carnot')).toBeVisible();

    await page.getByRole('button', { name: 'Archiver' }).click();
    const archive = page.getByRole('dialog', { name: 'Archiver ce sujet' });
    await archive.getByRole('button', { name: 'Archiver' }).click();
    await expect(archive.getByText('Indiquez le motif de l’archivage.')).toBeVisible();
    await archive.getByLabel('Motif').fill('Énoncé à vérifier');
    await archive.getByRole('button', { name: 'Archiver' }).click();
    await expect(page.getByText(/Archivé le .* : Énoncé à vérifier/)).toBeVisible();

    const publicPage = await page.context().newPage();
    await publicPage.goto(`/sujets/${lib.documents.thermo}`);
    await expect(publicPage.getByRole('heading', { level: 1 })).toHaveText('Cette page n’existe pas.');

    await page.getByRole('button', { name: 'Restaurer' }).click();
    await expect(page.getByRole('link', { name: 'Voir la page publique' })).toBeVisible();
    await publicPage.reload();
    await expect(publicPage.getByRole('heading', { level: 1 })).toHaveText(LIBRARY.documents.thermo);
    await expect(publicPage.getByText('2023-2024', { exact: true })).toBeVisible();
  });

  test('traiter un signalement', async ({ page }) => {
    await login(page, ACCOUNTS.admin, '/admin/signalements');
    const item = page.getByRole('listitem').filter({ hasText: 'L’épreuve date de 2023-2024.' });
    await expect(item.getByRole('link', { name: LIBRARY.documents.thermo })).toBeVisible();
    await item.getByLabel('Note de traitement (facultatif)').fill('Année corrigée');
    await item.getByRole('button', { name: 'Marquer comme résolu' }).click();
    await expect(page.getByText('Aucun nouveau signalement.')).toBeVisible();
    await page.getByRole('link', { name: 'Résolus' }).click();
    await expect(page.getByText('Année corrigée')).toBeVisible();
    await expectAccessible(page);
  });
});
