import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { ACCOUNTS } from './support/accounts';
import { login } from './support/login';

const SCREENSHOTS = 'e2e/screenshots';

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, 'la page ne doit pas défiler horizontalement').toBeLessThanOrEqual(0);
}

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  const blocking = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(
    blocking.map((v) => `${v.id} : ${v.help} (${v.nodes.length})`),
    'aucune violation d’accessibilité grave',
  ).toEqual([]);
}

test.describe('Portail public', () => {
  test('accueil : contenu, langue, accessibilité, mobile', async ({ page }, info) => {
    const response = await page.goto('/');
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle('Aube Nouvelle Archives');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('anciens sujets');
    await expect(page.getByRole('img', { name: /Fiche d’archive vierge/ })).toBeVisible();
    // Les quatre provenances de corrigés sont expliquées.
    for (const label of [
      'Correction officielle',
      'Validée par un enseignant',
      'Correction communautaire, non vérifiée',
      'Proposée par une IA',
    ]) {
      await expect(page.getByText(label, { exact: true })).toBeVisible();
    }
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: `${SCREENSHOTS}/${info.project.name}-accueil.png`, fullPage: true });
  });

  test('le lien d’évitement mène au contenu au clavier', async ({ page }) => {
    test.skip(test.info().project.name === 'mobile', 'navigation clavier testée sur bureau');
    await page.goto('/');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Aller au contenu' });
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#contenu$/);
  });

  test('page introuvable : 404 en français, retour à l’accueil', async ({ page }, info) => {
    const response = await page.goto('/sujets/inexistant');
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cette page n’existe pas.');
    await expectAccessible(page);
    await page.screenshot({ path: `${SCREENSHOTS}/${info.project.name}-404.png`, fullPage: true });
    await page.getByRole('link', { name: 'Revenir à l’accueil' }).click();
    await expect(page).toHaveURL('/');
  });

  test('en-têtes de sécurité du portail', async ({ request }) => {
    const res = await request.get('/');
    expect(res.headers()['x-frame-options']).toBe('DENY');
    expect(res.headers()['x-content-type-options']).toBe('nosniff');
    expect(res.headers()['x-powered-by']).toBeUndefined();
  });
});

test.describe('Administration', () => {
  test('tableau de bord : état réel du service, actualisation', async ({ page }, info) => {
    await login(page, ACCOUNTS.admin, '/admin');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tableau de bord');
    const status = page.getByRole('region', { name: 'État du service' });
    // API, base de données, cache : trois services opérationnels (données lues sur /api/health/ready).
    await expect(status.getByText('Opérationnel')).toHaveCount(3);
    await expect(status.getByText(/Vérifié à \d{2}:\d{2}:\d{2}/)).toBeVisible();

    const before = await status.locator('time').getAttribute('datetime');
    await page.waitForTimeout(1100);
    await page.getByRole('button', { name: 'Actualiser' }).click();
    await expect(status.locator('time')).not.toHaveAttribute('datetime', before ?? '');

    await expect(page.getByRole('link', { name: 'Tableau de bord' })).toHaveAttribute('aria-current', 'page');
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: `${SCREENSHOTS}/${info.project.name}-admin.png`, fullPage: true });
  });

  test('n’est pas indexée par les moteurs de recherche', async ({ page }) => {
    await page.goto('/connexion');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });

  test('connexion et gestion de la structure : utilisables sur mobile', async ({ page }, info) => {
    await page.goto('/connexion');
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: `${SCREENSHOTS}/${info.project.name}-connexion.png`, fullPage: true });

    await login(page, ACCOUNTS.admin, '/admin/structure');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Structure universitaire');
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: `${SCREENSHOTS}/${info.project.name}-structure-lecture.png`, fullPage: true });
  });
});
