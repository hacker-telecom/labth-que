# AUBE NOUVELLE ARCHIVES — Design system

Le portail sert d'abord des étudiants qui cherchent un ancien sujet, souvent sur téléphone et avec une connexion lente. Le design doit être sobre, institutionnel et très lisible. Il a un seul élément de caractère : **la fiche d'archive**.

## Élément signature : la fiche d'archive

`apps/web/src/components/archive/archive-sheet.tsx`

Elle reprend l'en-tête imprimé des sujets d'examen :
- un double filet en haut, avec une encoche couleur aube ;
- le nom de l'établissement en serif ;
- les champs de classement alignés (année, faculté, filière, niveau, semestre, matière, épreuve, durée) ;
- le titre du sujet.

Vierge, elle sert d'illustration (accueil). Remplie, elle devient la carte de chaque document (à partir de la phase 6). La marque du logotype (`ArchiveMark`) en est la miniature.

C'est le seul élément appuyé du système : c'est aussi le seul à porter une ombre (`shadow-fiche`), et l'encoche est le seul usage de la couleur aube à l'intérieur d'un contenu.

## Couleurs

| Jeton | Valeur | Usage |
|---|---|---|
| `encre` | `#102A5C` | Titres, actions principales, liens. |
| `encre-fonce` | `#0B1F47` | Survol des actions. |
| `nuit` | `#0A1A3A` | Administration (barre latérale), pied de page. |
| `papier` | `#FFFFFF` | Fond. |
| `brume` | `#F3F6FB` | Surfaces secondaires, fond de l'administration. |
| `trait` | `#D6DEEB` | Filets, bordures, lignes vierges de la fiche. |
| `aube` | `#E8A33D` | Accent discret : encoche de la fiche, filet de mise en avant, élément actif de la navigation d'administration, focus sur fond nuit. **Jamais pour du texte sur fond clair** (contraste insuffisant). |
| `texte` / `texte-doux` | `#1A2333` / `#566174` | Texte courant / secondaire (contraste AA sur papier et brume). |
| `succes`, `erreur`, `attention` | + `-fond` | États. Toujours accompagnés d'une icône et d'un libellé, jamais la couleur seule. |

Les jetons sont définis dans `apps/web/src/app/globals.css` (`@theme` de Tailwind CSS 4) et s'utilisent comme classes : `bg-encre`, `text-texte-doux`, `border-trait`…

## Typographie

- **Source Serif 4** (variable, axe de taille optique) : titres, logotype, champs de la fiche. Elle évoque l'imprimé des sujets d'examen.
- **Atkinson Hyperlegible Next** : interface et texte courant. Elle a été conçue pour distinguer les caractères proches (l/I/1, 0/O), ce qui est utile sur petit écran et pour les références de cours.

Les deux sont auto-hébergées (paquets fontsource) : aucun appel à un service externe.

Échelle (rapport 1,25) : `text-petit`, `text-corps`, `text-intro`, `text-titre-4` à `text-titre-1`, `text-affiche`. Les lignes de texte font au plus 58 à 65 caractères (`max-w-[60ch]`).

À éviter : les étiquettes en capitales espacées au-dessus des titres, mettre un seul mot d'un titre en couleur, et la numérotation décorative. Une liste n'est numérotée que si elle décrit une séquence réelle, comme le parcours faculté → filière → niveau → semestre → matière.

## Composants

| Composant | Fichier | Notes |
|---|---|---|
| `Button` | `components/ui/button.tsx` | Variantes `principal`, `secondaire`, `discret`, `nuit` ; `type="button"` par défaut ; `asChild` pour habiller un lien. |
| `StatusPill` | `components/ui/status.tsx` | Icône et libellé obligatoires. |
| `ArchiveSheet` | `components/archive/archive-sheet.tsx` | Fiche d'archive (vierge ou renseignée). |
| `CorrectionBadge` | `components/archive/correction-badge.tsx` | Provenance d'un corrigé : officielle (pleine, encre), validée par un enseignant (succès), communautaire non vérifiée (pointillés), IA (pointillés, attention). Les libellés suivent l'énumération `correction_category` de la base. |
| `Field`, `Input`, `Select`, `Textarea`, `FormError` | `components/ui/form.tsx` | Libellé associé, aide et erreur reliées au champ (`aria-describedby`), état invalide annoncé (`aria-invalid`). Listes déroulantes natives : les plus fiables sur mobile. |
| `Dialog` | `components/ui/dialog.tsx` | Radix : focus piégé, Échap, titre annoncé. Sur mobile, s'ouvre en bas de l'écran ; double filet de la fiche en haut. |
| `ActionsMenu` | `components/ui/menu.tsx` | Menu « … » des lignes d'administration, navigable au clavier. Actions destructrices en rouge, toujours suivies d'une confirmation qui montre les conséquences. |

Les composants suivent l'approche de shadcn/ui : écrits dans le projet, construits sur les primitives Radix (paquet `radix-ui`) et `class-variance-authority`. Le registre en ligne de shadcn n'est pas utilisé.

## Mise en page

- **Portail public** : en-tête blanc avec filet, contenu aligné à gauche, largeur maximale `max-w-6xl`, sections séparées par des filets et non par des cartes, pied de page nuit.
- **Administration** : barre latérale nuit (en haut sur mobile), contenu sur fond brume dans des panneaux blancs. Plus dense, aucune décoration. N'apparaissent dans la navigation que les modules réellement disponibles.

## Qualité minimale (vérifiée par `apps/web/e2e`)

- Aucune violation d'accessibilité grave ou critique (axe, WCAG 2.1 AA).
- Aucun défilement horizontal sur mobile (Pixel 7).
- Focus clavier visible partout ; lien « Aller au contenu ».
- Mouvements réduits si l'utilisateur le demande (`prefers-reduced-motion`).
- Pages d'erreur et 404 en français, avec une action pour repartir.
- Après chaque action d'administration, un message de confirmation est annoncé (`<output aria-live="polite">`), avec le nom de l'élément.
