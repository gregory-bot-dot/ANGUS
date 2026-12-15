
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
