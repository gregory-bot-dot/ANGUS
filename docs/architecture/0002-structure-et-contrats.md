ANGUS — Structure du dépôt et contrats internes

Document : ARCH-0002
Date : 10 décembre 2026
Statut : Proposition de fondation

1. Objectif

Définir une organisation claire du dépôt ANGUS afin de séparer l’interface, l’API, le moteur central et les composants transversaux.

Cette structure doit permettre de faire évoluer ANGUS sans devoir reconstruire l’ensemble du projet.

2. Organisation du dépôt

ANGUS/
│
├── apps/
│   └── web/                  # Interface web et PWA
│
├── services/
│   └── api/                  # API Cloudflare Workers
│
├── packages/
│   ├── core/                 # Moteur central ANGUS
│   ├── contracts/            # Formats et contrats d'échange
│   └── security/             # Règles et contrôles de sécurité
│
├── docs/
│   ├── decisions/            # Décisions techniques
│   └── architecture/         # Documentation de l'architecture
│
├── tests/
│   ├── core/
│   ├── api/
│   └── security/
│
├── README.md
└── architecture.md

Cette structure constitue la cible initiale. Les dossiers seront créés progressivement, lorsqu’ils accueilleront réellement du code.

3. Responsabilités

apps/web

* Afficher l’interface ANGUS.
* Gérer les interactions utilisateur.
* Communiquer avec l’API.
* Présenter les missions et leurs résultats.

L’interface ne contient aucune clé secrète et ne prend aucune décision d’autorisation.

services/api

* Recevoir les requêtes.
* Vérifier l’authentification.
* Appliquer les contrôles d’accès.
* Valider les données reçues.
* Transmettre les demandes au CORE.
* Retourner les résultats.

packages/core

* Comprendre les demandes.
* Organiser le traitement.
* Coordonner les composants.
* Sélectionner les capacités nécessaires.
* Contrôler les résultats.

Le CORE ne dépend ni de l’interface web ni d’un fournisseur IA particulier.

packages/contracts

Définir les formats communs utilisés entre les composants :

* Requêtes.
* Réponses.
* Erreurs.
* Identifiants.
* États des missions.
* Informations de contexte.

packages/security

Centraliser les règles de sécurité :

* Permissions.
* Vérifications d’accès.
* Niveaux d’autorisation.
* Confirmations nécessaires.
* Traçabilité des actions.

4. Contrat entre interface et API

Toutes les communications passent par une API versionnée.

Préfixe initial :

/api/v1

Format des échanges : JSON.

Une requête doit pouvoir identifier :

* L’action demandée.
* Les données nécessaires.
* Le contexte autorisé.

Une réponse doit contenir :

* Un statut.
* Les données du résultat, si disponibles.
* Une erreur structurée, si nécessaire.

L’interface ne communique jamais directement avec le CORE.

5. Contrat entre API et CORE

L’API transmet au CORE une demande normalisée accompagnée du contexte authentifié et des autorisations applicables.

Le CORE retourne un résultat structuré.

Le CORE ne doit pas :

* Accéder directement aux éléments de l’interface.
* Exposer des secrets.
* Contourner les permissions.
* Exécuter une action sensible sans confirmation requise.

6. Principes techniques

* TypeScript comme langage de référence initial.
* Modules indépendants.
* Contrats explicites entre composants.
* Validation des entrées.
* Tests automatisés.
* Journalisation des opérations importantes.
* Compatibilité avec Cloudflare Workers.
* Aucune dépendance obligatoire à un fournisseur IA.

Le framework de l’interface et les bibliothèques complémentaires seront choisis séparément.

7. Règle de développement

Chaque nouveau composant doit respecter cette organisation.

Aucun module métier avancé ne sera ajouté avant la mise en place et la validation de cette fondation.

Les dossiers et services seront créés progressivement, sans déployer inutilement des infrastructures.

8. Prochaine étape

Définir le premier socle exécutable : API minimale, CORE indépendant et premiers tests, avant de construire les fonctionnalités d’ANGUS.