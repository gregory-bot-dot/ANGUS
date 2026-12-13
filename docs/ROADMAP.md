ANGUS — Feuille de route

Document de pilotage du projet. Les statuts décrivent ce qui est réellement présent dans le dépôt ou vérifié dans l’environnement, pas ce qui est seulement envisagé.

Vision

ANGUS doit devenir un assistant personnel capable de comprendre un objectif complexe, d’analyser le contexte, de préparer une mission, de mobiliser des compétences et des outils, puis d’exécuter les étapes autorisées, de vérifier les résultats et d’en rendre compte.

Principe de contrôle : ANGUS propose, l’utilisateur approuve. Aucune action sensible ou modification ne doit être exécutée sans les permissions et validations requises.

État général

* Socle technique et sécurité — fondations en place : API Cloudflare, authentification Firebase vérifiée côté serveur, permissions D1 et séparation des responsabilités.
* Compétences (SKILLS) — fondations en place : catalogue initial et sélection selon la demande et les permissions. Les compétences de départ restent limitées.
* Missions — préparation et consultation en place : génération d’un plan de mission, validation côté serveur, enregistrement D1, liste et consultation avec contrôle de propriété.
* Cycle de vie des missions — en cours : migration D1 mission_events appliquée. Les routes et traitements sécurisés de pause, reprise et annulation restent à implémenter.
* Exécution réelle des missions — à construire : le plan est préparé et stocké, mais son exécution orchestrée n’est pas encore disponible.
* Outils métier — à construire : le registre d’exécution ne contient pas encore de handlers métier opérationnels.
* Agents spécialisés — à construire.
* Interface mobile iPhone — à construire et améliorer au fil des capacités.

Feuille de route

1. Terminer le cycle de vie des missions — EN COURS

Objectif : permettre de piloter une mission sans contourner les permissions ni le système d’approbation.

À réaliser :

* définir et faire respecter les transitions d’état autorisées ;
* demander l’approbation avant toute transition qui l’exige ;
* implémenter pause, reprise et annulation côté serveur ;
* enregistrer chaque transition dans mission_events ;
* empêcher les accès inter-utilisateurs et les doubles transitions concurrentes ;
* ajouter des tests de permissions, d’approbation, d’historique et de cas d’erreur.

Critère de fin : les transitions sont testées, persistées, traçables et accessibles uniquement à leur propriétaire avec les permissions appropriées.

2. Construire le moteur d’exécution des missions

* exécuter les étapes dans l’ordre prévu ;
* respecter les dépendances entre étapes ;
* enregistrer résultats, erreurs et état d’avancement ;
* permettre la reprise contrôlée après une pause ou un échec ;
* vérifier les résultats avant de déclarer une mission terminée.

Critère de fin : une mission simple peut être exécutée de bout en bout, avec historique et tests.

3. Donner de vraies capacités à ANGUS

* enregistrer des outils concrets dans le registre ;
* relier les compétences aux outils autorisés ;
* commencer par des opérations limitées et vérifiables ;
* développer l’analyse de dépôts GitHub, la préparation de correctifs, les tests et la vérification ;
* appliquer les limites de modification et demander l’accord avant écriture ou déploiement.

Critère de fin : chaque outil possède un contrat, des permissions, des validations et des tests.

4. Ajouter les agents spécialisés

* définir un contrat commun pour les agents ;
* créer progressivement des rôles ciblés : développeur, recherche, analyse, vérification et organisation ;
* confier leur coordination au moteur de missions ;
* tracer les contributions et contrôler les résultats.

Critère de fin : plusieurs agents peuvent contribuer à une même mission sans contourner les règles de sécurité.

5. Renforcer la mémoire et le contexte durable

* conserver les informations utiles aux projets et aux missions ;
* retrouver le contexte pertinent au bon moment ;
* distinguer faits, préférences, décisions et hypothèses ;
* permettre à l’utilisateur de consulter et contrôler les informations mémorisées.

Critère de fin : ANGUS peut reprendre un travail antérieur à partir de données persistées et vérifiables.

6. Construire l’expérience mobile

* tableau de bord des missions ;
* suivi des étapes et des résultats ;
* écran clair pour les demandes d’approbation ;
* accès aux permissions et connexions ;
* interface utilisable confortablement sur iPhone.

Critère de fin : les opérations courantes peuvent être pilotées depuis l’iPhone sans manipulation technique inutile.

7. Valider l’assistant complet

Scénario de validation : l’utilisateur formule un objectif complexe ; ANGUS clarifie si nécessaire, analyse le contexte, prépare une mission, explique les actions prévues, attend les approbations, exécute les étapes autorisées, vérifie les résultats et fournit un compte rendu fidèle.

Critère de fin : ce scénario fonctionne de bout en bout avec tests, journalisation, contrôles d’accès et absence d’action non approuvée.

Règles de pilotage

1. Une fonctionnalité n’est déclarée terminée que lorsque son code, ses tests et son comportement attendu sont vérifiés.
2. Les migrations D1 doivent être appliquées et confirmées dans l’environnement cible.
3. Les permissions sont contrôlées côté serveur ; le navigateur ne peut pas s’accorder de droits.
4. Les actions de modification ou sensibles nécessitent l’approbation prévue.
5. Les documents d’architecture décrivent les contrats et décisions ; cette feuille de route décrit l’ordre de construction et l’état d’avancement.
6. Éviter la documentation redondante : mettre à jour le document existant lorsqu’il couvre déjà le sujet.

Prochaine étape

Terminer l’implémentation sécurisée du cycle de vie des missions, en réutilisant le système d’approbation existant et en journalisant les transitions dans mission_events.