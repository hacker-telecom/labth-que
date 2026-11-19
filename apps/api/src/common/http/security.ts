import helmet from 'helmet';

/**
 * En-têtes de sécurité de l'API. L'API ne sert que du JSON et la
 * documentation Swagger ; la politique de sécurité du contenu (CSP) est donc
 * stricte : aucun script en ligne, aucun contenu externe, pas d'intégration
 * dans un cadre. Le portail web (Next.js) a sa propre politique.
 */
export function securityHeaders() {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        // Swagger UI applique des styles en ligne à ses composants.
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    referrerPolicy: { policy: 'no-referrer' },
    // HSTS : posé par Nginx en production, qui termine le HTTPS.
    strictTransportSecurity: false,
  });
}
