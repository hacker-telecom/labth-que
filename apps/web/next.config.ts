import type { NextConfig } from 'next';

/**
 * Adresse de l'API vue depuis le serveur Next.js (rendu serveur, réécritures).
 * En production, Nginx sert /api directement : la réécriture ne sert qu'au
 * développement, pour que le navigateur reste sur une seule origine.
 */
const apiInternalUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:3000';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  reactStrictMode: true,
  poweredByHeader: false,
  // Sortie autonome pour l'image Docker (phase 11) : NEXT_OUTPUT=standalone au build.
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiInternalUrl}/api/:path*` }];
  },
};

export default nextConfig;
