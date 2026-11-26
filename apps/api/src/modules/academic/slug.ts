/**
 * Identifiant d'URL lisible à partir d'un libellé :
 * « Génie électrique & énergétique » → « genie-electrique-energetique ».
 */
export function slugify(label: string, maxLength = 100): string {
  const slug = label
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '');
  return slug || 'element';
}

/** Ajoute -2, -3… jusqu'à trouver un identifiant libre. */
export async function uniqueSlug(base: string, isTaken: (slug: string) => Promise<boolean>): Promise<string> {
  let candidate = base;
  for (let n = 2; await isTaken(candidate); n++) {
    candidate = `${base.slice(0, 95)}-${n}`;
  }
  return candidate;
}
