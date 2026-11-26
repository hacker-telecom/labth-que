/**
 * Chemin interne sûr pour une redirection après connexion : jamais vers un
 * autre site (« //exemple.com », « /\exemple.com », URL absolue).
 */
export function safeNextPath(value: string | null | undefined, fallback = '/admin'): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return fallback;
  return value;
}
