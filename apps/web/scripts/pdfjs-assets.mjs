// Copie dans public/pdfjs/ les fichiers dont la visionneuse a besoin au moment de
// la lecture (worker, polices standard, tables de caractères, décodeurs). Ils sont
// servis par le portail lui-même : aucune ressource n'est chargée depuis un autre site.
import { cp, mkdir, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const source = dirname(require.resolve('pdfjs-dist/package.json'));
const target = join(import.meta.dirname, '..', 'public', 'pdfjs');

await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });
await cp(join(source, 'build', 'pdf.worker.min.mjs'), join(target, 'pdf.worker.min.mjs'));
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  await cp(join(source, dir), join(target, dir), { recursive: true });
}
console.log(`Ressources de la visionneuse PDF copiées dans ${target}`);
