import { slugify, uniqueSlug } from './slug.js';

describe('Identifiants d’URL', () => {
  it.each([
    ['École supérieure d’Informatique', 'ecole-superieure-d-informatique'],
    ['Génie électrique & énergétique', 'genie-electrique-energetique'],
    ['  L1 — Tronc commun  ', 'l1-tronc-commun'],
    ['***', 'element'],
  ])('%s → %s', (label, expected) => {
    expect(slugify(label)).toBe(expected);
  });

  it('ajoute un suffixe tant que l’identifiant est pris', async () => {
    const taken = new Set(['droit', 'droit-2']);
    expect(await uniqueSlug('droit', async (s) => taken.has(s))).toBe('droit-3');
  });
});
