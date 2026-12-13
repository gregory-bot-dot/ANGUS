
# ANGUS — Structure du dépôt et contrats internes

- Document : ARCH-0002
- Date de mise à jour : 13 décembre 2026
- Statut : Architecture de référence — structure actuelle et évolutions prévues

## 1. Objectif

Décrire l'organisation réelle du dépôt ANGUS, les responsabilités de ses principaux modules et les règles qui encadrent leurs échanges.

Ce document distingue :
- La structure effectivement présente dans le dépôt.
- Les évolutions architecturales prévues.
- Les règles à respecter lors de l'ajout de nouveaux composants.

La documentation ne doit pas imposer une migration de dossiers sans nécessité technique.

## 2. Structure actuelle du dépôt

```text
ANGUS/
├── .github/
│   └── workflows/            # CI, déploiement et migrations
├── docs/
│   ├── architecture/         # Contrats et architecture
│   ├── decisions/            # Décisions techniques
│   └── security/             # Procédures de sécurité
├── migrations/               # Migrations de la base D1
├── packages/
│   ├── contracts/            # Contrats et types partagés
│   ├── core/                 # Moteur central
│   ├── security/             # Identité et permissions
│   ├── skills/               # Manifestes et registre des Skills
│   └── tools/                # Manifestes et registre des outils
├── services/
│   └── api/                  # API Cloudflare Workers
├── index.html                # Interface web actuelle
├── architecture.md           # Architecture générale de référence
├── package.json
├── tsconfig.json
├── vitest.config.ts
└── wrangler.jsonc
```

Les tests automatisés sont actuellement placés à proximité du code qu'ils vérifient, notamment dans les répertoires `src`.

Cette organisation est volontaire : elle facilite l'évolution indépendante des modules.

## 3. Évolutions possibles

Les évolutions suivantes ne sont pas considérées comme déjà réalisées :

- Déplacer l'interface dans `apps/web` si sa complexité le justifie.
- Ajouter des packages indépendants pour les Missions, Agents et Automations.
- Ajouter des espaces de tests transversaux si des scénarios nécessitent plusieurs modules.
- Séparer davantage les services lorsque leurs responsabilités le nécessiteront.

Aucune migration ne doit être réalisée uniquement pour reproduire une arborescence théorique.

## 4. Responsabilités des composants

### Interface — `index.html`

- Présenter l'interface ANGUS.
- Gérer les interactions utilisateur.
- Communiquer avec l'API.
- Afficher les informations de mémoire et les résultats.

L'interface ne détient aucun secret serveur et ne décide jamais des autorisations.

### API — `services/api`

- Recevoir les requêtes.
- Vérifier l'authentification.
- Appliquer les contrôles d'accès.
- Valider les données.
- Coordonner les services et le CORE.
- Retourner des réponses structurées.

L'API constitue la frontière de confiance entre l'interface et les composants internes.

### CORE — `packages/core`

- Traiter les demandes.
- Coordonner les capacités disponibles.
- Appliquer les règles d'accès aux outils et aux Skills.
- Préparer l'évolution vers l'orchestration des missions.

Le CORE ne doit pas dépendre de l'interface ni d'un fournisseur IA particulier.

### CONTRACTS — `packages/contracts`

- Définir les types partagés.
- Stabiliser les formats d'échange.
- Éviter les divergences entre l'API et les packages.
- Centraliser les contrats réellement communs.

Un contrat partagé doit être défini ici plutôt que dupliqué dans plusieurs modules.

### SECURITY — `packages/security`

- Vérifier les identités authentifiées.
- Déterminer les permissions.
- Contrôler les autorisations.
- Encadrer les actions sensibles.
- Appliquer le principe du moindre privilège.

Les contrôles de sécurité restent côté serveur.

### SKILLS — `packages/skills`

- Définir les manifestes des compétences.
- Valider leurs déclarations.
- Gérer leur registre.
- Contrôler les capacités et permissions associées.

### TOOLS — `packages/tools`

- Définir les manifestes des outils.
- Valider leurs déclarations.
- Gérer leur registre.
- Décrire les permissions et limites de chaque outil.

L'exécution effective d'un outil doit rester contrôlée côté serveur.

## 5. Composants fonctionnels prévus

Les composants suivants sont définis dans `architecture.md`, mais ne doivent pas être considérés comme intégralement implémentés tant que leur code et leurs tests ne le démontrent pas :

- MEMORY : mémoire persistante et structurée.
- MISSIONS : planification et suivi des objectifs.
- AGENTS : exécutants spécialisés coordonnés par CORE.
- CONNECT : intégrations avec les services externes.
- AUTOMATIONS : déclencheurs et traitements planifiés.

Leur ajout devra respecter les contrats existants et les règles SECURITY.

## 6. Contrat entre interface et API

Les communications entre l'interface et les services passent par l'API.

Les routes sont versionnées lorsque cela est nécessaire.

Format des échanges : JSON.

L'identité et les permissions sont déterminées côté serveur. Les données envoyées par le navigateur ne constituent jamais une preuve d'identité ou d'autorisation.

L'interface ne communique jamais directement avec les ressources internes protégées.

## 7. Contrat entre API et CORE

L'API transmet au CORE une demande validée et un contexte construit côté serveur.

Le CORE retourne un résultat structuré.

Le CORE ne doit pas :

- Accéder directement aux éléments de l'interface.
- Exposer des secrets.
- Faire confiance à des permissions non vérifiées.
- Contourner les contrôles SECURITY.
- Exécuter une action sensible sans validation requise.

Les contrats détaillés sont définis dans ARCH-0003 et ARCH-0004.

## 8. Principes techniques

- TypeScript comme langage de référence.
- Modules indépendants et responsabilités explicites.
- Contrats partagés et typés.
- Validation des entrées.
- Tests automatisés.
- Journalisation des opérations importantes.
- Compatibilité avec Cloudflare Workers.
- Fournisseurs IA interchangeables.
- Aucun secret dans le code navigateur ou le dépôt public.

## 9. Règles de développement

Chaque nouveau composant doit :

1. Avoir une responsabilité clairement définie.
2. Déclarer ses entrées et sorties.
3. Respecter les contrats partagés.
4. Appliquer les règles SECURITY.
5. Disposer de tests adaptés.
6. Ne pas dupliquer une responsabilité déjà existante.

Les nouvelles fonctionnalités ne doivent pas fragiliser les composants déjà validés.

Toute évolution importante de contrat doit être documentée.

## 10. État de référence

Au 13 décembre 2026 :

- API Cloudflare : présente et déployée.
- CORE : socle initial présent.
- SECURITY : identité et permissions présentes.
- CONTRACTS : package présent.
- SKILLS : manifestes et registre présents.
- TOOLS : manifestes et registre présents.
- MEMORY : premières fonctionnalités serveur présentes.
- Approbation et exécution contrôlée des actions : socle serveur testé.
- MISSIONS : orchestration complète à construire.
- AGENTS : à construire.
- CONNECT : à développer progressivement.
- AUTOMATIONS : à construire.
- Interface : présente sous forme de `index.html`.

Cet état décrit la présence des fondations, pas l'achèvement fonctionnel de chaque composant.

## 11. Prochaine étape

Poursuivre le développement à partir des composants existants, en vérifiant systématiquement la cohérence entre les contrats, les implémentations et les tests.

Aucune refonte générale de l'arborescence n'est nécessaire à ce stade.
