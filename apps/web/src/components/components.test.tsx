import { render, screen, within } from '@testing-library/react';
import { ServiceStatusView } from './admin/service-status';
import { ArchiveSheet } from './archive/archive-sheet';
import { CorrectionBadge } from './archive/correction-badge';
import { Button } from './ui/button';

describe('ArchiveSheet', () => {
  it('affiche les valeurs d’une fiche renseignée', () => {
    render(
      <ArchiveSheet
        institution="Université Aube Nouvelle"
        fields={[
          { label: 'Filière', value: 'Génie logiciel' },
          { label: 'Durée', value: '2 h', half: true },
        ]}
        title="Examen final d’algorithmique"
      />,
    );
    expect(screen.getByText('Génie logiciel')).toBeInTheDocument();
    expect(screen.getByText('Examen final d’algorithmique')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('présente une fiche vierge comme une illustration décrite', () => {
    render(
      <ArchiveSheet
        institution="Université Aube Nouvelle"
        fields={[{ label: 'Filière' }]}
        illustrationLabel="Fiche vierge d’exemple"
      />,
    );
    expect(screen.getByRole('img', { name: 'Fiche vierge d’exemple' })).toBeInTheDocument();
    // Le contenu décoratif n'est pas lu en double par les lecteurs d'écran.
    expect(screen.queryByRole('term')).not.toBeInTheDocument();
  });
});

describe('CorrectionBadge', () => {
  it('nomme toujours la provenance en toutes lettres', () => {
    render(<CorrectionBadge category="IA" />);
    expect(screen.getByText('Proposée par une IA')).toBeInTheDocument();
  });
});

describe('Button', () => {
  it('est de type « button » par défaut, pour ne pas soumettre un formulaire par accident', () => {
    render(<Button>Enregistrer</Button>);
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toHaveAttribute('type', 'button');
  });

  it('peut habiller un lien', () => {
    render(
      <Button asChild>
        <a href="https://www.exemple.org/reglement">Règlement</a>
      </Button>,
    );
    const link = screen.getByRole('link', { name: 'Règlement' });
    expect(link).toHaveAttribute('href', 'https://www.exemple.org/reglement');
    expect(link).not.toHaveAttribute('type');
  });
});

describe('ServiceStatusView', () => {
  const checkedAt = new Date('2026-11-19T16:30:00Z');

  it('montre chaque service opérationnel', () => {
    render(<ServiceStatusView status={{ apiReachable: true, database: 'up', redis: 'up', checkedAt }} />);
    expect(screen.getAllByText('Opérationnel')).toHaveLength(3);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    // Heure de Ouagadougou (UTC+0).
    expect(screen.getByText('16:30:00')).toBeInTheDocument();
  });

  it('signale une dépendance en panne', () => {
    render(<ServiceStatusView status={{ apiReachable: true, database: 'down', redis: 'up', checkedAt }} />);
    const row = screen.getByText('Base de données').closest('li') as HTMLElement;
    expect(within(row).getByText('Injoignable')).toBeInTheDocument();
  });

  it('explique quoi faire quand l’API ne répond pas', () => {
    render(<ServiceStatusView status={{ apiReachable: false, database: 'unknown', redis: 'unknown', checkedAt }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('L’API ne répond pas');
    expect(screen.getAllByText('Non vérifié')).toHaveLength(2);
  });
});
