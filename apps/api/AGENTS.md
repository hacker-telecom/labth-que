# AGENTS.md — @aube/api

## Projet

API et worker d'AUBE NOUVELLE ARCHIVES. Architecture et décisions : `../../docs/ARCHITECTURE.md`. Base de données : `README.md`.

- Langue du code : identifiants en anglais ; commentaires, messages d'erreur destinés aux utilisateurs et documentation en français.
- Aucune structure universitaire (faculté, filière, matière…) n'est codée en dur : tout vient de la base.
- Les données de démonstration sont marquées `[DÉMO]` et ne sont jamais chargées en production.
- Toute règle métier critique est appliquée par l'API **et** garantie par la base (contraintes, triggers), avec un test dans `test/db/`.
- Les clés d'API (IA, stockage, SMTP) ne sortent jamais de l'environnement du serveur.

## NestJS

Cette application utilise NestJS 12. Sa documentation est indexée sur https://docs.nestjs.com/llms.txt.

Le projet est en ESM : les imports relatifs se terminent par `.js`, `__dirname` n'existe pas (utiliser `import.meta.dirname`), et les tests utilisent Vitest (`vi.fn()`, pas `jest.fn()`).

Commandes : `npm run typecheck`, `npm run lint`, `npm test` (unitaires), `npm run test:db` (PostgreSQL requis).
