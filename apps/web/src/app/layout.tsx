import '@fontsource-variable/source-serif-4/opsz.css';
import '@fontsource-variable/atkinson-hyperlegible-next';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: {
    default: 'Aube Nouvelle Archives',
    template: '%s | Aube Nouvelle Archives',
  },
  description:
    'Anciens sujets de devoirs, d’examens, de TP et de TD de l’Université Aube Nouvelle, avec leurs corrigés.',
};

export const viewport: Viewport = {
  themeColor: '#102a5c',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <body className="min-h-dvh bg-papier antialiased">{children}</body>
    </html>
  );
}
