import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'la page ne doit pas défiler horizontalement').toBeLessThanOrEqual(0);
}

export async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  const blocking = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(
    blocking.map((v) => `${v.id} : ${v.help} (${v.nodes.map((n) => n.target).join(' | ')})`),
    'aucune violation d’accessibilité grave',
  ).toEqual([]);
}

/**
 * Relève les erreurs de la console et des scripts de la page. Les réponses
 * d'erreur attendues par un test (ex. 409 pour un doublon) se déclarent dans `allow`.
 */
export function collectErrors(page: Page, allow: RegExp[] = []) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !allow.some((r) => r.test(m.text()))) errors.push(m.text());
  });
  return errors;
}
