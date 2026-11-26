import { execFile } from 'node:child_process';
import { copyFile, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Exécution des outils système du worker (poppler, Tesseract, LibreOffice),
 * sans shell (arguments passés tels quels : aucune injection possible par un
 * nom de fichier), avec un délai maximal et une sortie bornée.
 */
export function run(command: string, args: string[], options: { timeoutMs: number; cwd?: string }): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      { timeout: options.timeoutMs, cwd: options.cwd, maxBuffer: 64 * 1024 * 1024, killSignal: 'SIGKILL' },
      (error, stdout, stderr) => {
        if (error) {
          const reason = error.killed ? `délai de ${options.timeoutMs / 1000} s dépassé` : stderr.trim().slice(0, 500) || error.message;
          reject(new Error(`${command} : ${reason}`));
          return;
        }
        resolve(stdout);
      },
    );
  });
}

export async function pdfPageCount(pdfPath: string): Promise<number> {
  const info = await run('pdfinfo', [pdfPath], { timeoutMs: 30_000 });
  const match = /^Pages:\s+(\d+)/m.exec(info);
  if (!match) throw new Error('pdfinfo : nombre de pages introuvable');
  return Number(match[1]);
}

/** Texte d'un PDF, une entrée par page (pdftotext sépare les pages par un saut de page). */
export async function pdfTextByPage(pdfPath: string): Promise<string[]> {
  const text = await run('pdftotext', ['-enc', 'UTF-8', '-layout', pdfPath, '-'], { timeoutMs: 120_000 });
  const pages = text.split('\f');
  if (pages.length > 1 && pages.at(-1)?.trim() === '') pages.pop();
  return pages.map((page) => page.replace(/[ \t]+\n/g, '\n').trim());
}

/** Un PDF est considéré comme scanné s'il contient moins de 40 caractères utiles par page. */
export function looksScanned(pages: string[]): boolean {
  const useful = pages.join('').replace(/\s+/g, '').length;
  return useful < 40 * Math.max(1, pages.length);
}

/**
 * OCR d'un PDF scanné : chaque page est rendue en image (pdftoppm, 300 ppp),
 * lue par Tesseract, qui produit son texte ET une page PDF portant une couche
 * de texte invisible ; les pages sont réassemblées (pdfunite) en un PDF
 * interrogeable, utilisé pour la prévisualisation.
 */
export async function ocrPdf(
  pdfPath: string,
  workDir: string,
  options: { languages: string; timeoutMs: number },
): Promise<{ pages: string[]; searchablePdf: string }> {
  await run('pdftoppm', ['-r', '300', '-gray', '-png', pdfPath, join(workDir, 'page')], { timeoutMs: options.timeoutMs });
  const images = (await readdir(workDir)).filter((f) => /^page-\d+\.png$/.test(f)).sort((a, b) => pageNumber(a) - pageNumber(b));
  const pages: string[] = [];
  const pagePdfs: string[] = [];
  for (const image of images) {
    const base = join(workDir, image.replace(/\.png$/, ''));
    await run('tesseract', [join(workDir, image), base, '-l', options.languages, 'pdf', 'txt'], { timeoutMs: options.timeoutMs });
    pages.push((await readFile(`${base}.txt`, 'utf8')).trim());
    pagePdfs.push(`${base}.pdf`);
  }
  const searchablePdf = join(workDir, 'ocr.pdf');
  if (pagePdfs.length === 1) {
    await copyFile(pagePdfs[0], searchablePdf);
  } else {
    await run('pdfunite', [...pagePdfs, searchablePdf], { timeoutMs: 60_000 });
  }
  return { pages, searchablePdf };
}

/** OCR d'une image (photo ou scan d'un sujet). */
export async function ocrImage(imagePath: string, options: { languages: string; timeoutMs: number }): Promise<string> {
  return (await run('tesseract', [imagePath, '-', '-l', options.languages], { timeoutMs: options.timeoutMs })).trim();
}

/** Conversion DOCX → PDF par LibreOffice sans interface (profil isolé par conversion). */
export async function docxToPdf(docxPath: string, workDir: string, timeoutMs: number): Promise<string> {
  await run(
    'soffice',
    [`-env:UserInstallation=file://${join(workDir, 'lo-profile')}`, '--headless', '--convert-to', 'pdf', '--outdir', workDir, docxPath],
    { timeoutMs },
  );
  const pdf = (await readdir(workDir)).find((f) => f.endsWith('.pdf'));
  if (!pdf) throw new Error('LibreOffice : aucun PDF produit');
  return join(workDir, pdf);
}

const pageNumber = (file: string) => Number(/(\d+)\.png$/.exec(file)?.[1] ?? 0);

/** Texte stocké : pages séparées par un saut de page (\f), pour retrouver la page d'un passage. */
export const joinPages = (pages: string[]) => pages.join('\n\f\n');
