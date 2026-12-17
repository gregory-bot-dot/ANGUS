
# ANGUS — Feuille de route

Document de pilotage du projet. Les statuts décrivent ce qui est réellement présent dans le dépôt ou vérifié dans l'environnement, pas ce qui est seulement envisagé.

## Vision

ANGUS doit devenir un assistant personnel capable de comprendre un objectif complexe, d'analyser le contexte, de préparer une mission, de mobiliser des compétences et des outils, puis d'exécuter les étapes autorisées, de vérifier les résultats et d'en rendre compte.

Principe de contrôle : ANGUS propose, l'utilisateur approuve. Aucune action sensible ou modification ne doit être exécutée sans les permissions et validations requises.

## État général

- Socle technique et sécurité — fondations en place : API Cloudflare, authentification Firebase vérifiée côté serveur, permissions D1 et séparation des responsabilités.
- Fournisseurs IA — intégration initiale en place : Groq principal et OpenRouter en secours, avec modes conversation et planification de mission.
- SKILLS — fondations en place : manifestes, registre, validation et sélection des compétences. Le catalogue et les capacités restent limités.
- MEMORY — fondations serveur en place : stockage et consultation de souvenirs. La recherche de contexte durable et son exploitation par CORE restent à approfondir.
- MISSIONS — planification et consultation en place : génération IA d'un plan, validation côté serveur, stockage D1, liste, détail et historique.
- Cycle de vie des missions — socle serveur en place : pause, reprise, annulation, approbation d'étape, transitions, dépendances et événements persistés. Les scénarios intégrés de bout en bout restent à renforcer.
- Exécution des étapes — première capacité en place : exécution IA d'une étape avec compétences sélectionnées, gestion d'erreur et reprise encadrée. L'API expose désormais les identifiants des étapes prêtes, sans déclencher leur exécution. L'orchestration complète d'une mission n'est pas encore disponible.
- Approbations — socle en place : validation liée à l'utilisateur et au contenu de l'action, expiration, consommation unique et reprise limitée après certains échecs IA. Les actions métier concrètes restent à développer.
- TOOLS — manifestes et registre présents ; les handlers métier opérationnels et leurs intégrations restent à construire.
- AGENTS, CONNECT et AUTOMATIONS — à construire progressivement.
- Interface mobile iPhone — interface initiale présente ; tableau de bord des missions et parcours complet d'approbation restent à développer.


## Feuille de route produit — référence principale

### Vision

ANGUS doit devenir le centre de commande personnel de l'utilisateur : un assistant capable de comprendre ses projets, reprendre leur contexte, préparer et suivre des missions, coordonner les IA et outils pertinents et intervenir sur les applications autorisées.

Principes :
- ANGUS propose et prépare ; l'utilisateur approuve les actions sensibles.
- Une intelligence centrale coordonne les projets, missions, conversations, IA et outils.
- Ne connecter que les services qui apportent une réelle valeur à ANGUS.
- Privilégier les services gratuits ou abordables, en vérifiant leurs API, quotas, coûts et conditions de confidentialité.
- Priorité à une expérience réellement utilisable sur iPhone.
- Éviter les catalogues inutiles et les infrastructures interminables.
- Ne pas dupliquer les conversations, missions et événements dans la mémoire ou le journal.

### Architecture fonctionnelle

- CORE : compréhension et coordination.
- MEMORY : connaissances durables et contexte.
- PROJECTS : projets, applications et état d'avancement.
- MISSIONS : travaux confiés à ANGUS, étapes et résultats.
- ACTIONS : opérations préparées, permissions et approbations.
- ACTIVITY : chronologie globale des événements.
- CONVERSATIONS : historique et reprise des échanges.
- IA ET SERVICES : fournisseurs, modèles et outils sélectionnés.

### Chantier prioritaire — Espace IA & Connecteurs

Objectif : améliorer l'interface d'ANGUS tout en lui donnant progressivement accès à davantage de fournisseurs d'IA et d'outils réellement utiles.

1. **Auditer l'existant**
   - Examiner les fournisseurs, modèles, clés API, mécanismes de secours et registres d'outils.
   - Identifier ce qui fonctionne et ce qui doit être amélioré.

2. **Créer l'espace IA & Connecteurs**
   - Interface claire et adaptée à l'iPhone.
   - Gestion centralisée des fournisseurs, modèles, connexions et outils.
   - Affichage des connexions actives, erreurs et disponibilités.

3. **Gérer plusieurs clés API**
   - Ajouter, modifier, tester et désactiver des clés.
   - Stocker les secrets exclusivement côté serveur.
   - Sécuriser les accès et ne jamais exposer les clés dans le navigateur.

4. **Ajouter de nouveaux fournisseurs IA**
   - Découvrir des fournisseurs notamment avec https://www.aixploria.com/.
   - Vérifier les API, tarifs, quotas, documentation et confidentialité.
   - Privilégier les offres gratuites ou abordables.
   - Ne retenir que les fournisseurs apportant une vraie valeur.

5. **Intégrer des outils utiles**
   - Recherche web et documentaire.
   - Analyse et gestion de fichiers.
   - GitHub et Cloudflare.
   - Automatisations et connecteurs pertinents.
   - Vérifier permissions, sécurité et fonctionnement de chaque outil.

6. **Connecter tout cela au CORE**
   - Sélection intelligente du fournisseur, modèle ou outil selon la tâche.
   - Gestion des quotas et solutions de secours.
   - Vérification et unification des résultats.

Règle : aucune intégration pour faire du nombre. Chaque service doit répondre à un besoin concret d'ANGUS.
Extension — Connecteurs d’applications et services

Objectif : permettre à ANGUS de se connecter aux applications créées par l’utilisateur et aux services externes, au-delà des seuls fournisseurs d’intelligence artificielle.

1. Applications prioritaires

* Family Hub.
* AI HUB.
* O P’tites Mouettes.
* ANGUS lui-même et ses futures API.
* GitHub et Cloudflare.
* Autres applications et services sélectionnés selon leur utilité réelle.

2. Gestion centralisée des connexions

* Enregistrer plusieurs connexions API dans un espace central.
* Distinguer les fournisseurs IA des applications et services connectés.
* Gérer les différents modes d’authentification : clé API, OAuth ou jeton dédié selon le service.
* Chiffrer les secrets exclusivement côté serveur.
* Ajouter, modifier, tester, activer, désactiver et révoquer les connexions.
* Afficher leur état, leurs permissions et leurs éventuelles erreurs.

3. Connecteurs intelligents

* Créer un adaptateur spécifique pour chaque application ou service.
* Définir les opérations disponibles et leurs paramètres.
* Permettre à ANGUS de consulter les informations autorisées.
* Permettre à ANGUS de préparer et déclencher des actions autorisées.
* Normaliser les réponses pour que le CORE puisse exploiter les résultats.
* Gérer les erreurs, quotas, indisponibilités et solutions de secours.

4. Pilotage des applications personnelles

ANGUS doit progressivement pouvoir :

* Consulter les données autorisées de Family Hub.
* Interagir avec les fonctions disponibles dans AI HUB.
* Consulter et piloter les fonctions autorisées de O P’tites Mouettes.
* Suivre l’état des applications et de leurs services.
* Préparer des modifications et opérations.
* Coordonner des actions entre plusieurs applications.

5. Coordination inter-applications

* Transmettre des informations entre applications lorsque cela est autorisé.
* Utiliser plusieurs connecteurs dans une même mission.
* Faire circuler les résultats d’une étape vers la suivante.
* Vérifier les résultats de chaque opération.
* Éviter les doublons et les répétitions d’actions.
* Tracer les opérations dans ACTIVITY.

6. Sécurité et approbations

* Chaque connexion possède son propre périmètre de permissions.
* Vérification des droits côté serveur.
* Isolation stricte des données par utilisateur.
* Aucun accès global automatique à une application.
* Lecture seule par défaut lors des premières intégrations.
* Approbation explicite avant les modifications et actions sensibles.
* Journalisation des appels, décisions et résultats.
* Possibilité de désactiver ou révoquer immédiatement une connexion.

7. Architecture technique

Construire progressivement :

* Un registre central des connexions.
* Un système générique de connecteurs.
* Des adaptateurs spécifiques par application.
* Un registre des outils exposés par chaque connecteur.
* Un contrôle centralisé des permissions.
* Une intégration au CORE, aux MISSIONS et à ACTIVITY.

Le gestionnaire des fournisseurs IA reste une catégorie spécialisée et distincte de ces connecteurs.

8. Ordre de réalisation

1. Définir les contrats génériques de connexion et de connecteur.
2. Finaliser le gestionnaire sécurisé des fournisseurs IA.
3. Auditer les API de Family Hub, AI HUB et O P’tites Mouettes.
4. Commencer par une connexion en lecture seule et un test de santé.
5. Ajouter progressivement les opérations préparées.
6. Ajouter les actions avec approbation.
7. Relier les connecteurs au CORE et à l’orchestration des missions.
8. Tester les échanges entre applications.

Règle fondamentale : ne connecter que des services utiles. Chaque connecteur doit apporter une capacité concrète à ANGUS, avec des permissions limitées et des résultats vérifiables.

Statut : accepté dans la vision produit ; conception et implémentation à réaliser.
### Phases produit

1. **Relier réellement projets et missions — EN COURS**
   - Stockage des projets et des missions réalisé.
   - Relation projectId et sécurité propriétaire réalisées.
   - Prochaine tâche : rattacher les nouvelles missions au projet lors de leur préparation.
   - Ajouter le filtre des missions par projet lors de la construction de l'espace Projets.

2. **Créer le journal global ACTIVITY**
   - Historique des décisions, missions, approbations et actions.
   - Suivi de ce qu'ANGUS prépare, réalise et termine.
   - Référencer les données existantes sans les dupliquer.

3. **Améliorer les conversations et la navigation**
   - Retrouver et reprendre les conversations.
   - Relier les conversations aux projets et missions.
   - Interface claire et confortable sur iPhone.

4. **Construire une mémoire transversale**
   - Retrouver le contexte utile d'un projet.
   - Conserver les décisions et informations durables.
   - Reprendre un travail même depuis une autre conversation.

5. **Connecter les IA et services utiles**
   - Plusieurs fournisseurs et clés API.
   - Évaluation des capacités, quotas, coûts et confidentialité.
   - Intégrations choisies pour leur utilité réelle.

6. **Développer la coordination intelligente**
   - Sélection automatique du modèle adapté.
   - Collaboration de plusieurs IA si nécessaire.
   - Gestion des erreurs, quotas et solutions de secours.
   - Vérification et unification des résultats.

7. **Créer et piloter des applications**
   - Analyser les dépôts et applications.
   - Préparer des modifications concrètes.
   - Demander l'approbation avant les actions sensibles.
   - Suivre commits, tests et déploiements.

### Règle de progression

Avancer par capacités concrètes, sécurisées et vérifiables. Ne pas attendre que toute l'infrastructure soit terminée pour rendre ANGUS utile. Les statuts ne sont validés qu'après vérification.

## Feuille de route

### 1. Consolider le cycle de vie des missions — EN COURS

Déjà présent dans le dépôt :
- transitions serveur de pause, reprise et annulation ;
- contrôle du propriétaire et des permissions ;
- journalisation des événements de mission ;
- transitions d'étapes : approbation, démarrage, réussite et échec ;
- contrôle des dépendances et déverrouillage des étapes ;
- blocage du démarrage et de la reprise d'une étape si la mission n'est pas dans un état exécutable ;
- approbation d'une étape sans déclenchement automatique de son exécution ;
- reprise limitée et contrôlée après un échec d'exécution IA ;
- tests automatisés couvrant les principaux cas et la concurrence de reprise.

À renforcer :
- tests intégrés couvrant le cycle complet : planification, approbation, exécution, pause, reprise, annulation et historique ;
- vérifier les transitions concurrentes et les cas limites entre mission et étape ;
- vérifier dans l'environnement cible les migrations D1 et les comportements persistés.

Critère de fin : les transitions sont testées de bout en bout, persistées, traçables et accessibles uniquement à leur propriétaire avec les permissions appropriées.

### 2. Construire l'orchestration complète des missions — PROCHAINE PRIORITÉ

- parcourir les étapes dans l'ordre prévu ;
- déterminer automatiquement les étapes prêtes à partir de leurs dépendances — première brique exposée dans l'API de consultation ;
- coordonner les approbations sans les confondre avec l'exécution ;
- arrêter ou suspendre proprement le traitement selon l'état de la mission ;
- reprendre après un échec sans répéter aveuglément une action ;
- calculer l'état global et le résultat final de la mission ;
- vérifier les résultats avant de déclarer une mission terminée.

État actuel : ANGUS sait exécuter une étape IA isolée ; il ne sait pas encore orchestrer seul toutes les étapes d'une mission de bout en bout.

Critère de fin : une mission simple peut être exécutée de bout en bout, avec historique, contrôles et tests.

### 3. Donner de vraies capacités à ANGUS

- enregistrer des outils concrets dans le registre ;
- relier les compétences aux outils autorisés ;
- commencer par des opérations limitées et vérifiables ;
- développer l'analyse de dépôts GitHub, la préparation de correctifs, les tests et la vérification ;
- appliquer les limites de modification et demander l'accord avant écriture ou déploiement.

Critère de fin : chaque outil possède un contrat, des permissions, des validations et des tests.

### 4. Ajouter les agents spécialisés

- définir un contrat commun pour les agents ;
- créer progressivement des rôles ciblés : développeur, recherche, analyse, vérification et organisation ;
- confier leur coordination au moteur de missions ;
- tracer les contributions et contrôler les résultats.

Critère de fin : plusieurs agents peuvent contribuer à une même mission sans contourner les règles de sécurité.

### 5. Renforcer la mémoire et le contexte durable

- conserver les informations utiles aux projets et aux missions ;
- retrouver le contexte pertinent au bon moment ;
- distinguer faits, préférences, décisions et hypothèses ;
- permettre à l'utilisateur de consulter et contrôler les informations mémorisées.

Critère de fin : ANGUS peut reprendre un travail antérieur à partir de données persistées et vérifiables.

### 6. Construire l'expérience mobile

- tableau de bord des missions ;
- suivi des étapes et des résultats ;
- écran clair pour les demandes d'approbation ;
- accès aux permissions et connexions ;
- interface utilisable confortablement sur iPhone.

Critère de fin : les opérations courantes peuvent être pilotées depuis l'iPhone sans manipulation technique inutile.

### 7. Valider l'assistant complet

Scénario de validation : l'utilisateur formule un objectif complexe ; ANGUS clarifie si nécessaire, analyse le contexte, prépare une mission, explique les actions prévues, attend les approbations, exécute les étapes autorisées, vérifie les résultats et fournit un compte rendu fidèle.

Critère de fin : ce scénario fonctionne de bout en bout avec tests, journalisation, contrôles d'accès et absence d'action non approuvée.

## Règles de pilotage

1. Une fonctionnalité n'est déclarée terminée que lorsque son code, ses tests et son comportement attendu sont vérifiés.
2. Les migrations D1 doivent être appliquées et confirmées dans l'environnement cible.
3. Les permissions sont contrôlées côté serveur ; le navigateur ne peut pas s'accorder de droits.
4. Les actions de modification ou sensibles nécessitent l'approbation prévue.
5. Les documents d'architecture décrivent les contrats et décisions ; cette feuille de route décrit l'ordre de construction et l'état d'avancement.
6. Éviter la documentation redondante : mettre à jour le document existant lorsqu'il couvre déjà le sujet.
7. Un succès de CI ou de compilation ne prouve pas à lui seul qu'un Worker a été déployé ni qu'un parcours complet a été vérifié en production.

## Prochaine étape

Construire l'orchestration complète des missions à partir des transitions, approbations et capacités d'exécution d'étape déjà présentes, en commençant par un scénario simple et entièrement testé.
