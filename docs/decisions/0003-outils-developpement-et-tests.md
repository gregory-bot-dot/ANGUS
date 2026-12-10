ADR-0003 — Outils de développement et stratégie de tests

Date : 10 décembre 2026
Statut : Accepté

1. Langage

TypeScript est le langage de référence d’ANGUS.

2. Environnement

* Node.js : environnement de développement.
* npm : gestion des dépendances.
* Wrangler : développement et déploiement Cloudflare.
* GitHub : versionnement du code.

3. Tests

* Vitest : framework de tests.
* Plugin officiel Cloudflare Vitest : tests dans le runtime Workers.
* Tests unitaires : vérifier chaque composant indépendamment.
* Tests d’intégration : vérifier les échanges entre composants.
* Tests de sécurité : vérifier les permissions et les accès.

4. Qualité

Chaque modification importante doit passer :

* La vérification TypeScript.
* Les tests concernés.
* Les contrôles de sécurité applicables.

5. Principes

* Pas de dépendance inutile.
* Pas de déploiement automatique sans validation initiale.
* Tests locaux avant mise en production.
* Aucun secret dans le dépôt.
* Architecture compatible avec Cloudflare.

6. Prochaine étape

Définir et construire le premier socle exécutable d’ANGUS : un CORE indépendant, une API minimale et leurs premiers tests.