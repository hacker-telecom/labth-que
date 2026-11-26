import { hashPassword, needsRehash, verifyPassword } from './password.js';

describe('Mots de passe (Argon2id natif)', () => {
  it('produit un hachage PHC Argon2id avec un sel différent à chaque fois', async () => {
    const a = await hashPassword('correct horse battery');
    const b = await hashPassword('correct horse battery');
    expect(a).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/);
    expect(a).not.toBe(b);
  });

  it('vérifie le bon mot de passe et rejette les autres', async () => {
    const hash = await hashPassword('Ouagadougou-2026!');
    expect(await verifyPassword('Ouagadougou-2026!', hash)).toBe(true);
    expect(await verifyPassword('ouagadougou-2026!', hash)).toBe(false);
    expect(await verifyPassword('', hash)).toBe(false);
  });

  it('normalise l’Unicode : un « é » composé ou décomposé est le même caractère', async () => {
    const hash = await hashPassword('Bobo-Dioulasso é');
    expect(await verifyPassword('Bobo-Dioulasso é', hash)).toBe(true);
  });

  it('rejette un hachage illisible et signale les paramètres trop faibles', async () => {
    expect(await verifyPassword('x', 'pas-un-hachage')).toBe(false);
    expect(needsRehash(await hashPassword('x'.repeat(12)))).toBe(false);
    expect(needsRehash('$argon2id$v=19$m=4096,t=1,p=1$c2FsdHNhbHRzYWx0c2FsdA$aGFzaGhhc2hoYXNoaGFzaGhhc2hoYXNoaGFzaGhhc2g')).toBe(true);
  });
});
