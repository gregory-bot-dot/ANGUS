ANGUS — Architecture technique

Version : 1.0 — Fondation du projet
Statut : Architecture de référence initiale

1. Vision

ANGUS est un assistant personnel autonome, modulaire et évolutif.

Il doit être capable de comprendre des demandes, mémoriser les informations utiles, planifier des missions, utiliser des outils, coordonner des agents spécialisés et vérifier les résultats obtenus.

ANGUS est un projet indépendant. Hermes Agent de Nous Research constitue une référence d’inspiration architecturale, mais ANGUS possède sa propre architecture et son identité.

2. Architecture générale

ANGUS repose sur huit composants fonctionnels :

1. ANGUS CORE
2. MEMORY
3. SKILLS
4. MISSIONS
5. AGENTS
6. CONNECT
7. TOOLS
8. AUTOMATIONS

Un neuvième composant transversal assure la sécurité : SECURITY.

L’interface utilisateur est indépendante du moteur central.

3. ANGUS CORE — Le cerveau central

Responsabilités :

* Comprendre les demandes.
* Déterminer les objectifs.
* Sélectionner les capacités nécessaires.
* Coordonner les composants.
* Gérer les échanges avec les modèles IA.
* Contrôler les résultats.
* Présenter une réponse cohérente.

CORE ne doit pas contenir directement toutes les fonctionnalités. Il orchestre des composants indépendants.

4. MEMORY — La mémoire

La mémoire doit être persistante et structurée.

Elle distingue :

* Informations personnelles et préférences.
* Contexte des projets.
* Connaissances acquises.
* Historique des missions.
* Informations temporaires.

Principes :

* Éviter les doublons.
* Conserver l’origine des informations.
* Pouvoir corriger et actualiser les souvenirs.
* Contrôler les informations sensibles.
* Ne pas confondre historique et connaissance durable.

5. SKILLS — Les compétences

Les Skills représentent les capacités spécialisées d’ANGUS.

Exemples :

* Développement informatique.
* Analyse de projets.
* Recherche documentaire.
* Gestion de fichiers.
* Organisation personnelle.
* Analyse de données.

Chaque Skill possède une description, des instructions, des prérequis et des permissions.

ANGUS pourra ultérieurement créer et améliorer des Skills, sous contrôle et avec historique des modifications.

6. MISSIONS — L’exécution des objectifs

Une mission est un objectif que ANGUS doit atteindre.

Cycle d’une mission :

1. Compréhension.
2. Planification.
3. Décomposition en tâches.
4. Exécution.
5. Vérification.
6. Compte rendu.

Les missions doivent être suivies et pouvoir être interrompues ou reprises.

7. AGENTS — Les spécialistes

Les agents sont des exécutants spécialisés coordonnés par CORE.

Exemples :

* Agent développeur.
* Agent chercheur.
* Agent analyste.
* Agent vérificateur.
* Agent organisateur.

Chaque agent dispose uniquement des permissions nécessaires à sa mission.

La délégation doit rester contrôlée par CORE.

8. CONNECT — Les connexions

CONNECT gère les intégrations avec les services externes.

Exemples :

* GitHub.
* Services Cloud.
* API de fournisseurs IA.
* Applications personnelles.
* Services de stockage.

Les connexions sont indépendantes des Skills et des Missions.

9. TOOLS — Les outils

Les outils permettent de réaliser des actions concrètes.

Exemples :

* Lire et modifier des fichiers.
* Effectuer des recherches.
* Exécuter du code dans un environnement contrôlé.
* Consulter des données.
* Interagir avec des API.

Chaque outil doit déclarer ses permissions et ses limites.

10. AUTOMATIONS — Les automatisations

Ce composant gère les missions déclenchées automatiquement.

Exemples :

* Tâches planifiées.
* Vérifications périodiques.
* Notifications.
* Suivi de projets.
* Déclencheurs événementiels.

Les automatisations doivent être indépendantes de l’interface et fonctionner même lorsque celle-ci est fermée.

11. SECURITY — La sécurité

La sécurité est transversale à tous les composants.

Règles fondamentales :

* Aucun secret dans le code public ou côté navigateur.
* Authentification obligatoire pour les espaces privés.
* Autorisations minimales.
* Validation humaine pour les actions sensibles.
* Journalisation des actions importantes.
* Isolation des agents et de leurs outils.
* Protection des données personnelles.
* Possibilité d’interrompre une mission.

L’autonomie ne signifie jamais absence de contrôle.

12. INTERFACE — L’expérience utilisateur

L’interface doit être accessible depuis :

* iPhone.
* Ordinateur.
* Navigateur web.
* Application PWA.

Fonctionnalités prévues :

* Conversation avec ANGUS.
* Interaction vocale.
* Tableau de bord.
* Suivi des missions.
* Gestion de la mémoire.
* Gestion des Skills.
* Historique des activités.
* Notifications.

L’interface ne doit jamais être indispensable au fonctionnement du moteur central.

13. Principes techniques

ANGUS doit respecter les principes suivants :

* Architecture modulaire.
* Composants indépendants.
* API internes clairement définies.
* Fournisseurs IA interchangeables.
* Mémoire persistante.
* Exécution contrôlée.
* Journalisation.
* Tests des composants.
* Évolutivité sans réécriture complète.

Les technologies définitives seront sélectionnées après une étude de compatibilité, de sécurité, de coûts et d’hébergement.

14. Ordre de développement

1. Documentation et architecture.
2. Fondation technique et SECURITY.
3. ANGUS CORE.
4. MEMORY.
5. SKILLS et TOOLS.
6. MISSIONS.
7. AGENTS.
8. CONNECT.
9. AUTOMATIONS.
10. Interface complète.

15. Règle fondamentale

ANGUS doit être conçu comme un système autonome composé de capacités indépendantes, et non comme un simple chatbot auquel on ajoute progressivement des boutons.

Chaque composant doit pouvoir évoluer sans déstabiliser l’ensemble du système.

Objectif final : construire un assistant personnel réellement capable de comprendre, apprendre, planifier, agir et progresser, tout en restant sécurisé et contrôlable.