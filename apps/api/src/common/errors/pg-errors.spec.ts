import { findPgError, mapPgError } from './pg-errors.js';

const pgError = (code: string, constraint?: string) => ({
  code,
  constraint,
  severity: 'ERROR',
  message: 'duplicate key value violates unique constraint "x" — détail interne',
});

describe('Traduction des erreurs PostgreSQL', () => {
  it('retrouve l’erreur d’origine enveloppée par Drizzle', () => {
    const wrapped = new Error('Failed query: insert into …', { cause: pgError('23505', 'roles_code_unique') });
    expect(findPgError(wrapped)?.constraint).toBe('roles_code_unique');
  });

  it('ignore les erreurs qui ne viennent pas de PostgreSQL', () => {
    expect(findPgError(new Error('autre'))).toBeUndefined();
    expect(findPgError({ code: 'ECONNREFUSED' })).toBeUndefined();
  });

  it.each([
    ['23505', 409, 'CONFLICT'],
    ['23503', 409, 'DEPENDENCY_CONFLICT'],
    ['23514', 422, 'BUSINESS_RULE_VIOLATION'],
    ['22P02', 400, 'BAD_REQUEST'],
  ])('traduit %s en %i %s sans exposer le message SQL', (code, status, errorCode) => {
    const mapped = mapPgError(pgError(code, 'contrainte'));
    expect(mapped?.status).toBe(status);
    expect(mapped?.code).toBe(errorCode);
    expect(mapped?.message).not.toMatch(/duplicate|détail interne/);
  });

  it('laisse les autres erreurs en erreur interne', () => {
    expect(mapPgError(pgError('42P01'))).toBeUndefined();
  });
});
