import { readFileSync } from 'node:fs';
import { detectFileKind, safeFilename } from './file-kind.js';
import { looksScanned } from './tools.js';

const fixture = (name: string) => readFileSync(new URL(`../../../test/fixtures/${name}`, import.meta.url));

describe('Type réel des fichiers', () => {
  it.each([
    ['sujet-texte.pdf', 'pdf'],
    ['sujet-scanne.pdf', 'pdf'],
    ['sujet.docx', 'docx'],
    ['td-photo.png', 'png'],
  ])('%s est reconnu comme %s', async (name, kind) => {
    expect(await detectFileKind(fixture(name))).toBe(kind);
  });

  it('refuse un exécutable renommé en .pdf, du texte brut et une archive ZIP quelconque', async () => {
    expect(await detectFileKind(fixture('faux.pdf'))).toBeUndefined();
    expect(await detectFileKind(Buffer.from('Ceci n’est pas un PDF'))).toBeUndefined();
    const zip = Buffer.from('504b0304140000000000', 'hex');
    expect(await detectFileKind(Buffer.concat([zip, Buffer.alloc(100)]))).toBeUndefined();
  });

  it('produit des noms de fichiers sûrs', () => {
    expect(safeFilename('../../etc/passwd', 'pdf')).toBe('etc-passwd.pdf');
    expect(safeFilename('Examen final — Analyse 1 (2024).exe', 'pdf')).toBe('Examen final - Analyse 1 -2024-.pdf');
    expect(safeFilename('', 'docx')).toBe('document.docx');
  });

  it('distingue un PDF scanné d’un PDF avec texte', () => {
    expect(looksScanned(['', '  '])).toBe(true);
    expect(looksScanned(['Exercice 1 : calculer la dérivée de la fonction f définie sur R.'])).toBe(false);
  });
});
