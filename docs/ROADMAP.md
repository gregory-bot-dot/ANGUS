ANGUS — FEUILLE DE ROUTE OFFICIELLE

Projet : ANGUS
Vision : assistant personnel intelligent, complet et polyvalent.
Stratégie fournisseurs : gratuit en priorité absolue.
Infrastructure : Cloudflare Workers, D1, Firebase, GitHub et fournisseurs IA.
Document : référence principale de pilotage du projet.

Les statuts décrivent ce qui est réellement présent dans le dépôt ou vérifié dans l’environnement. Une fonctionnalité envisagée n’est jamais considérée comme terminée.

REVUE DE SUIVI — 22 DÉCEMBRE 2026

Cette revue actualise les informations historiques ci-dessous. Elle distingue le code présent, les contrôles automatisés et les validations fonctionnelles réelles.

* VALIDÉ — Socle API Cloudflare, authentification Firebase et permissions contrôlées côté serveur.
* VALIDÉ — Connexions fournisseurs Groq et OpenRouter présentes ; gestion des connexions et stockage des secrets côté serveur dans ANGUS.
* AUDIT READ-ONLY — Les conversations et l’exécution des étapes de mission utilisent le registre D1 par utilisateur (`createUserAIProviders`), mais `mission-plan-route.ts` construit encore directement Groq/OpenRouter depuis les secrets d’environnement. Ces deux parcours doivent être unifiés avant la migration.
* AUDIT READ-ONLY — AI HUB dispose d’un proxy multi-fournisseurs dans `worker.js` (route POST `/`, authentification Firebase) et d’une route spéciale Family Hub par jeton de service. Aucun endpoint générique ANGUS ni contrat serveur-à-serveur dédié n’a été identifié dans ce Worker.
* AUDIT READ-ONLY — Le catalogue des fournisseurs/modèles d’AI HUB est encore déclaré dans le code du Worker (`AI_PROVIDERS`) et les clés sont lues depuis ses secrets d’environnement. La centralisation cible doit formaliser le registre, les droits par application et le contrat de consommation.
* À TESTER — Bascule réelle Groq vers OpenRouter en situation de quota/erreur ; ne pas confondre mécanisme implémenté et scénario de secours validé.
* VALIDÉ FONCTIONNELLEMENT — Recherche Web par Tavily : la recherche d’informations officielles sur Quimper a été testée avec succès. Préserver ce parcours.
* EN PLACE — Mémoire : enregistrement, archivage et consultation ; la recherche sémantique et la récupération contextuelle automatique restent à développer.
* EN PLACE — Missions : planification, stockage, historique, étapes, transitions et gestion des approbations.
* VALIDÉ DANS LE CODE — Suppression de l’historique des missions, individuellement et globalement, en conservant les missions en cours (commit eeda768955e117e8d21e3ee534a5ba34f5d775c9).
* EN PLACE — Agents : catalogue, manifestes, rôles, permissions, attribution initiale et planification des couches d’exécution.
* EN COURS — Le planificateur détermine séquentiel, parallèle ou hybride, mais l’exécution réelle des missions reste séquentielle. Le parallèle et l’hybride ne sont pas validés de bout en bout.
* EN COURS — Projets : stockage et relation technique avec les missions présents ; rattachement automatique à la création et filtrage complet des missions par projet à confirmer.
* VALIDÉ — Sur le commit ca5e1309e99f1da6721f8d662d89726c7e3d6ebb, ANGUS CI et le déploiement Cloudflare sont réussis.

ARCHITECTURE CIBLE ANGUS / AI HUB

* ANGUS reste responsable du CORE, des missions, des agents, des compétences, de la mémoire, des permissions, de l’orchestration et de la vérification.
* AI HUB devient la passerelle IA commune de l’écosystème : catalogue fournisseurs/modèles, clés API, tests, quotas, disponibilité, routage et secours.
* Les nouveaux fournisseurs IA et leurs clés sont ajoutés dans AI HUB, pas directement dans ANGUS.
* ANGUS appelle AI HUB au moyen d’un contrat serveur-à-serveur authentifié. Aucun secret fournisseur ne doit être transmis au navigateur ni exposé à ANGUS.
* Migration progressive : auditer les appels actuels, définir le contrat, intégrer le client AI HUB, tester Groq/OpenRouter et le secours, puis seulement retirer les connexions directes ANGUS.
* La recherche Tavily reste dans ANGUS pendant cette première migration afin de préserver la recherche actuellement fonctionnelle. Son éventuelle centralisation fera l’objet d’une décision distincte.
* Les permissions propres à ANGUS, les validations humaines et les autorisations d’actions sensibles restent sous le contrôle d’ANGUS.

GESTION CENTRALISÉE DES SERVICES API NON-IA — AI HUB

Objectif : AI HUB ne gère pas uniquement les modèles IA. Il doit aussi devenir le catalogue sécurisé des API et services externes gratuits utiles aux applications.

Périmètre envisagé :
* Fournisseurs IA : Gemini, Groq, OpenRouter et autres modèles strictement gratuits vérifiés.
* Services de données : Open-Meteo, Open Food Facts, IGN/Géoplateforme, data.gouv.fr, transport.data.gouv.fr, Nager.Date et autres sources validées.
* Chaque service possède une fiche : catégorie, endpoint officiel, mode d’authentification, gratuité, quotas, conditions d’usage, confidentialité, état, tests et applications autorisées.
* Les clés et jetons sont stockés côté serveur dans AI HUB ; aucune clé n’est exposée au navigateur ou aux applications clientes.
* Les applications ne consomment que les services explicitement autorisés ; ANGUS orchestre et vérifie les usages selon les permissions métier.
* Aucune bascule vers une API payante, aucun dépassement volontaire d’un quota gratuit et aucune activation d’un service non vérifié.
* Les offres gratuites, quotas et conditions sont revérifiés avant activation puis périodiquement.

Ordre de réalisation :
1. Finaliser l’intégration Gemini dans le gestionnaire IA AI HUB, avec chiffrement, test réel et liste blanche des seuls modèles dont le tarif gratuit est confirmé.
2. Concevoir le catalogue distinct « Services API » sans mélanger ces services avec les fournisseurs IA.
3. Intégrer en priorité les services publics et les API utiles aux applications : Open Food Facts, IGN/Géoplateforme, Open-Meteo et transport.data.gouv.fr.
4. Définir un contrat sécurisé de consommation par ANGUS et par application.
5. Ajouter tests, suivi des quotas, alertes de changement de conditions et désactivation contrôlée.
6. Étendre progressivement à d’autres services après vérification officielle.

Cette feuille de route décrit les évolutions à construire ; elle ne signifie pas que ces services sont déjà intégrés ou activés.

ARCHITECTURE CIBLE DE L’ÉCOSYSTÈME APPLICATIF

Objectif : faire d’ANGUS le point d’entrée intelligent commun des applications, et d’AI HUB le gestionnaire central des capacités et fournisseurs IA.

* Applications concernées : Family Hub, O P’tites Mouettes, Repas2 et les futures applications autorisées.
* Chaque application transmet ses demandes à ANGUS au moyen d’un contrat d’intégration commun et authentifié.
* ANGUS comprend la demande, applique les compétences et règles métier adaptées, coordonne les agents, consulte uniquement les données explicitement autorisées par l’application, puis vérifie le résultat.
* Lorsqu’une capacité IA est nécessaire, ANGUS sollicite AI HUB côté serveur. AI HUB choisit le fournisseur et le modèle, exécute l’appel et retourne le résultat à ANGUS.
* ANGUS renvoie ensuite à l’application un résultat structuré adapté à son interface et à son domaine.
* Chaque application conserve ses données, son interface, ses fonctions métier et ses règles d’accès. L’intégration à ANGUS ne crée aucun accès global implicite aux données.
* Les autorisations sont limitées par application, utilisateur, opération et niveau de sensibilité. Les actions sensibles restent soumises à approbation.
* Les applications ne reçoivent jamais les clés API des fournisseurs. Les secrets restent dans AI HUB et ne sont jamais exposés au navigateur.

Ordre de migration : définir le contrat ANGUS ↔ AI HUB ; valider les appels IA d’ANGUS via AI HUB ; définir le contrat commun application ↔ ANGUS ; intégrer une application pilote ; tester l’isolation des données et les permissions ; étendre ensuite aux autres applications.

Cette architecture est une cible progressive : elle ne signifie pas que les applications sont déjà connectées à ANGUS ni que les appels IA d’ANGUS passent déjà obligatoirement par AI HUB.


⸻

1. VISION DU PROJET

ANGUS doit devenir un assistant personnel capable de comprendre un objectif complexe, d’analyser le contexte, de préparer une mission, de mobiliser des compétences et des outils, puis d’exécuter les étapes autorisées, de vérifier les résultats et d’en rendre compte.

ANGUS doit progressivement pouvoir :

* Comprendre les demandes et les objectifs.
* Retrouver les informations utiles dans sa mémoire.
* Comprendre les projets et leur historique.
* Rechercher et analyser des informations sur Internet.
* Utiliser plusieurs fournisseurs d’intelligence artificielle.
* Sélectionner automatiquement les outils adaptés.
* Organiser et exécuter des missions.
* Coordonner des agents spécialisés.
* Analyser des fichiers, documents et dépôts GitHub.
* Se connecter aux applications autorisées.
* Préparer des actions et demander leur approbation.
* Vérifier les résultats et conserver une trace des opérations.

Principes fondamentaux

1. ANGUS propose et prépare ; l’utilisateur approuve les actions sensibles.
2. Privilégier les solutions réellement gratuites.
3. Ne jamais activer automatiquement une API payante.
4. Construire une architecture indépendante des fournisseurs IA.
5. Conserver les protections et permissions existantes.
6. Éviter les fonctionnalités redondantes.
7. Utiliser les services externes uniquement lorsqu’ils apportent une vraie valeur.
8. Privilégier une expérience simple et réellement utilisable sur iPhone.
9. Vérifier les résultats avant de déclarer une opération terminée.
10. Construire progressivement un système modulaire et évolutif.

2. ÉTAT GÉNÉRAL DU PROJET

Socle technique et sécurité

Fondations en place :

* API Cloudflare.
* Authentification Firebase vérifiée côté serveur.
* Permissions D1.
* Séparation des responsabilités.
* Gestion des actions protégées.

Fournisseurs IA

Intégration initiale en place :

* Groq comme fournisseur principal.
* OpenRouter comme fournisseur de secours.
* Modes conversation et planification de mission.
* Gestion initiale des erreurs et des solutions de secours.

À approfondir :

* Gestion centralisée des fournisseurs.
* Ajout de modèles et de clés.
* Suivi des quotas.
* Routage intelligent.
* Contrôle des coûts et des restrictions.

SKILLS

Fondations en place :

* Manifestes.
* Registre.
* Validation.
* Sélection des compétences.

À développer :

* Catalogue plus complet.
* Compétences spécialisées.
* Connexion aux outils métier.
* Tests et validation des compétences.

MEMORY

Fondations serveur en place :

* Stockage des souvenirs.
* Consultation des souvenirs.

À approfondir :

* Recherche de contexte durable.
* Recherche sémantique.
* Récupération automatique des informations pertinentes.
* Exploitation de la mémoire par CORE.
* Gestion des contradictions et des doublons.

MISSIONS

Planification et consultation en place :

* Génération IA d’un plan.
* Validation côté serveur.
* Stockage D1.
* Liste et détail des missions.
* Historique.

Cycle de vie :

* Pause.
* Reprise.
* Annulation.
* Approbation d’étape.
* Dépendances.
* Transitions.
* Événements persistés.

Exécution :

* Première capacité d’exécution IA d’une étape.
* Gestion d’erreur.
* Reprise encadrée.
* Identification des étapes prêtes.

L’orchestration complète d’une mission n’est pas encore disponible.

État technique vérifié le 21 décembre 2026 : le planificateur d’agents sait valider un plan et attribuer des agents. Le moteur d’orchestration et la route d’avancement exécutent toutefois encore les étapes séquentiellement. La collaboration parallèle et hybride n’est donc pas opérationnelle de bout en bout.

Mise à jour du 22 décembre 2026 : le commit a5aff6726c6688b9b4195f3baa26e05bc1010ef5 n’est plus la référence de validation. Sur le commit ca5e1309e99f1da6721f8d662d89726c7e3d6ebb, les workflows ANGUS CI et Déploiement Cloudflare sont réussis. Cela valide ces contrôles automatisés et ce déploiement, mais ne remplace pas les tests fonctionnels de bout en bout.

APPROBATIONS

Socle en place :

* Validation liée à l’utilisateur et au contenu de l’action.
* Expiration.
* Consommation unique.
* Reprise limitée après certains échecs IA.

Les actions métier concrètes restent à développer.

TOOLS

* Manifestes et registre présents.
* Handlers métier opérationnels et intégrations à développer.

AGENTS

Fondations présentes dans le dépôt :

* Catalogue d’agents et manifestes.
* Validation des manifestes et registre.
* Rôles, compétences et permissions.
* Planification et attribution initiale des étapes aux agents.

À finaliser : collaboration réelle entre agents, exécution parallèle et hybride, transmissions structurées, vérification des résultats et tests intégrés.

CONNECT et AUTOMATIONS

À construire progressivement.

Interface mobile

* Interface initiale présente.
* Tableau de bord des missions à développer.
* Parcours complet d’approbation à développer.
* Optimisation continue pour iPhone et Safari.

⸻

3. ARCHITECTURE FONCTIONNELLE CIBLE

ANGUS sera organisé autour de composants indépendants.

Composant	Responsabilité
CORE	Compréhension et coordination
MEMORY	Connaissances durables et contexte
PROJECTS	Projets, applications et état d’avancement
MISSIONS	Travaux confiés à ANGUS et résultats
ACTIONS	Opérations préparées et approbations
ACTIVITY	Chronologie globale des événements
CONVERSATIONS	Historique et reprise des échanges
AI HUB CLIENT	Appels IA via la passerelle centrale AI HUB
INTEGRATION MONITOR	État des connecteurs applicatifs autorisés (hors fournisseurs IA)
AGENT MANAGER	Agents spécialisés
TOOLS MANAGER	Outils et intégrations
WEB RESEARCH	Recherche et analyse Internet
DOCUMENT ENGINE	Analyse et traitement des documents
VOICE INTELLIGENCE	Fonctions vocales avancées
DEVELOPER INTELLIGENCE	Assistance au développement

Le CORE doit rester indépendant des fournisseurs et des services externes.

Les composants communiquent au moyen de contrats définis, de permissions contrôlées et de résultats vérifiables.

⸻

4. PRIORITÉ TECHNIQUE ACTUELLE — ORCHESTRATION DES MISSIONS

Statut : prochaine priorité technique.

État existant

Déjà présent dans le dépôt :

* Transitions serveur de pause, reprise et annulation.
* Contrôle du propriétaire et des permissions.
* Journalisation des événements de mission.
* Transitions d’étapes : approbation, démarrage, réussite et échec.
* Contrôle des dépendances et déverrouillage des étapes.
* Blocage du démarrage et de la reprise si la mission n’est pas exécutable.
* Approbation d’une étape sans déclenchement automatique de son exécution.
* Reprise limitée et contrôlée après un échec d’exécution IA.
* Tests automatisés couvrant les principaux cas et la concurrence de reprise.

Travaux à réaliser

* [ ]	Parcourir automatiquement les étapes dans l’ordre prévu.
* [ ]	Déterminer les étapes prêtes selon leurs dépendances.
* [ ]	Coordonner les approbations sans les confondre avec l’exécution.
* [ ]	Suspendre proprement le traitement lorsque nécessaire.
* [ ]	Reprendre après un échec sans répéter aveuglément une action.
* [ ]	Calculer l’état global de la mission.
* [ ]	Vérifier les résultats avant de déclarer une mission terminée.
* [ ]	Renforcer les tests intégrés de bout en bout.
* [ ]	Vérifier les transitions concurrentes.
* [ ]	Vérifier les migrations D1 dans l’environnement cible.

Critère de fin : une mission simple peut être exécutée de bout en bout, avec historique, contrôles, permissions et tests.

⸻

5. CHANTIER PRIORITAIRE — PASSERELLE ANGUS → AI HUB

Objectif : faire d’AI HUB l’unique gestionnaire central des fournisseurs et modèles IA de l’écosystème. ANGUS conserve un client de passerelle et les règles de décision propres aux missions, mais ne maintient pas un second registre de fournisseurs ou de clés IA.

5.1 Fournisseurs déjà utilisés — gestion centralisée dans AI HUB

Les connexions Groq et OpenRouter existent actuellement dans ANGUS. Elles constituent l’état de départ à migrer progressivement ; elles ne doivent pas être dupliquées durablement dans les deux systèmes.

Groq

Statut : déjà intégré.

Utilisations envisagées :

* Génération de texte.
* Exécution des missions IA.
* Modèles rapides.
* Transcription audio lorsque disponible.

Travaux :

* [ ]	Préserver les appels actuels pendant la migration.
* [ ]	Reprendre dans AI HUB la gestion des modèles, quotas et erreurs 429.
* [ ]	Valider le mécanisme de secours depuis AI HUB avant de retirer l’intégration directe d’ANGUS.

Documentation : https://console.groq.com/docs

OpenRouter

Statut : déjà intégré.

Utilisations envisagées :

* Accès à plusieurs modèles.
* Modèles gratuits disponibles.
* Fournisseur de secours.
* Comparaison des capacités des modèles.

Travaux :

* [ ]	Préserver l’intégration actuelle pendant la migration.
* [ ]	Identifier dans AI HUB les modèles gratuits disponibles.
* [ ]	Gérer les modèles indisponibles et les limites de requêtes dans AI HUB.
* [ ]	Empêcher dans AI HUB toute utilisation ou bascule automatique vers un modèle payant.

Documentation : https://openrouter.ai/docs

5.2 Nouveaux fournisseurs à étudier pour AI HUB

Les évaluations et intégrations de fournisseurs ci-dessous relèvent du gestionnaire AI HUB. ANGUS ne doit pas intégrer directement ces fournisseurs.

Google Gemini API

Utilisations envisagées :

* Assistant généraliste.
* Analyse de texte.
* Analyse de documents.
* Capacités multimodales.
* Analyse d’images lorsque le modèle le permet.

Travaux :

* [ ]	Vérifier les modèles gratuits.
* [ ]	Vérifier les quotas par modèle.
* [ ]	Vérifier les conditions de confidentialité.
* [ ]	Vérifier les restrictions d’utilisation.
* [ ]	Tester la compatibilité avec AI HUB et son contrat fournisseur.
* [ ]	Étudier le mécanisme de secours dans AI HUB.

Documentation : https://ai.google.dev/gemini-api/docs

Cloudflare Workers AI

Utilisations envisagées :

* Génération de texte.
* Modèles exécutés dans l’environnement Cloudflare.
* Embeddings selon les modèles disponibles.
* Traitements IA complémentaires.

Travaux :

* [ ]	Étudier les modèles accessibles.
* [ ]	Vérifier les quotas gratuits.
* [ ]	Vérifier les conditions du compte Cloudflare.
* [ ]	Évaluer les performances.
* [ ]	Comparer les coûts éventuels.
* [ ]	Étudier l’intégration au Worker AI HUB afin que les applications clientes n’appellent pas directement ce fournisseur.

Documentation : https://developers.cloudflare.com/workers-ai/

Cohere

Utilisations envisagées :

* Embeddings.
* Recherche sémantique.
* Classement de résultats.
* Recherche documentaire.

Travaux :

* [ ]	Vérifier les conditions de l’offre d’essai.
* [ ]	Vérifier les quotas par endpoint.
* [ ]	Tester les embeddings.
* [ ]	Tester le reranking.
* [ ]	Vérifier les conditions de confidentialité.
* [ ]	Comparer avec les alternatives gratuites.

Documentation : https://docs.cohere.com/

5.3 Autres fournisseurs à découvrir pour AI HUB

* [ ]	Identifier de nouveaux fournisseurs IA.
* [ ]	Étudier les APIs compatibles OpenAI.
* [ ]	Rechercher les modèles gratuits réellement accessibles.
* [ ]	Vérifier les conditions d’utilisation.
* [ ]	Évaluer les capacités et les limites.
* [ ]	Éviter les services qui nécessitent un paiement obligatoire.

Source de découverte : https://www.aixploria.com/

AIxploria sert à découvrir des outils et services. La présence d’un outil dans l’annuaire ne garantit ni l’existence d’une API ni sa gratuité.

5.4 Gestionnaire intelligent des fournisseurs — AI HUB

Responsabilité d’AI HUB, partagée par toutes les applications autorisées. ANGUS ne possède pas de gestionnaire fournisseur concurrent.

Document de conception et d’audit : [0007 — Gestion centralisée des fournisseurs IA dans AI HUB](architecture/0007-ai-hub-provider-management.md). Il précise l’état actuel des deux dépôts, l’onglet de gestion à créer, les données à migrer, le contrat sécurisé et les étapes de bascule.

Fonctionnalités attendues :

* [ ]	Ajouter et supprimer des fournisseurs.
* [ ]	Ajouter et modifier des clés API.
* [ ]	Stocker les secrets exclusivement côté serveur.
* [ ]	Tester les connexions.
* [ ]	Afficher les fournisseurs disponibles.
* [ ]	Gérer les modèles.
* [ ]	Définir un fournisseur principal.
* [ ]	Définir plusieurs fournisseurs de secours.
* [ ]	Choisir le modèle adapté à la tâche.
* [ ]	Gérer les quotas.
* [ ]	Gérer les erreurs et indisponibilités.
* [ ]	Éviter les appels inutiles.
* [ ]	Empêcher toute bascule automatique vers une offre payante.
* [ ]	Enregistrer les erreurs et les consommations.
* [ ]	Permettre l’activation et la désactivation des fournisseurs.

Architecture et responsabilités

* AI HUB détient le registre des fournisseurs et modèles, les clés, les tests de connexion, les quotas, le routage, les règles de gratuité et les mécanismes de secours.
* ANGUS transmet une demande IA à AI HUB avec le contexte strictement nécessaire, le type de tâche et les contraintes de modèle/coût autorisées.
* AI HUB retourne un résultat normalisé, l’identification du modèle/fournisseur utilisé et les informations d’usage disponibles ; il ne retourne jamais les secrets.
* Les secrets fournisseurs restent exclusivement côté serveur dans AI HUB. Aucun secret fournisseur n’est transmis au navigateur ni à ANGUS.

Étapes obligatoires :
* [ ] Cartographier tous les appels IA directs effectués par ANGUS et leurs dépendances.
* [ ] Définir le contrat stable de requête/réponse ANGUS ↔ AI HUB et sa version.
* [ ] Définir une authentification serveur-à-serveur et une identité distincte par application cliente.
* [ ] Limiter chaque identité aux opérations, modèles et quotas autorisés ; isoler les données et journaux par utilisateur/application.
* [ ] Étudier une liaison Cloudflare Service Binding si les Workers sont compatibles et dans le même compte ; sinon utiliser une API HTTPS authentifiée. Référence : https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/.
* [ ] Migrer d’abord un parcours non sensible, puis la génération et la planification.
* [ ] Tester Groq, OpenRouter, les erreurs 429/5xx, les délais, les réponses invalides et le secours réel.
* [ ] Vérifier les coûts/quota et interdire toute bascule automatique vers un fournisseur payant.
* [ ] Vérifier les journaux, les limites et l’absence de secrets dans les réponses.
* [ ] Retirer les connexions directes ANGUS seulement après validation fonctionnelle et sécurité.

Critère de fin : tous les appels IA concernés d’ANGUS passent par AI HUB, sans modifier le fonctionnement du CORE ni exposer les secrets.

⸻

6. SUPERVISION DES CONNECTEURS ET SERVICES

Priorité : élevée.

Séparer clairement les responsabilités : AI HUB supervise les fournisseurs et modèles IA ; ANGUS supervise les connexions aux applications et services métier. ANGUS peut afficher un état synthétique des capacités IA fourni par AI HUB, sans administrer les clés ni modifier le routage fournisseur.

Fonctionnalités côté ANGUS :

* [ ]	Liste des applications et services métier connectés.
* [ ]	État des connexions et date du dernier test.
* [ ]	Historique des erreurs et détection des indisponibilités.
* [ ]	Affichage des permissions associées à chaque connecteur.
* [ ]	Affichage en lecture seule de l’état des fournisseurs IA remonté par AI HUB (disponibilité, modèles autorisés, quotas et consommation lorsqu’ils sont fournis).

Les clés, modèles, quotas, routages, erreurs fournisseurs et consommations IA sont administrés dans AI HUB, pas dans ANGUS. La gestion, l’ajout, la rotation et la révocation des clés des fournisseurs IA restent exclusivement dans AI HUB.

Règles :

* Ne jamais afficher une clé API complète.
* Ne jamais enregistrer un secret dans le navigateur.
* Ne pas présenter un quota inconnu comme une valeur vérifiée.
* Distinguer les limites documentées des estimations.
* Ne jamais activer automatiquement un service payant.

Critère de fin : l’utilisateur peut comprendre quels services fonctionnent, lesquels sont limités et quelles ressources sont consommées.

⸻

7. WEB RESEARCH — RECHERCHE INTERNET

Priorité : élevée.

Donner à ANGUS la capacité de rechercher, consulter, comparer et synthétiser des informations provenant d’Internet.

État actuel : Tavily est déjà intégré directement dans ANGUS et le parcours de recherche officielle a été testé avec succès. Cette intégration doit rester inchangée pendant la migration initiale des fournisseurs IA vers AI HUB. Ne pas déplacer ni reconstruire la recherche sans validation séparée.

APIs à étudier

Tavily

Utilisation :

* Recherche Web pour les agents IA.
* Recherche ciblée.
* Extraction de résultats.
* Recherche approfondie.

Documentation : https://docs.tavily.com/

Exa

Utilisation :

* Recherche sémantique.
* Découverte de pages pertinentes.
* Recherche documentaire.
* Recherche approfondie.

Documentation : https://docs.exa.ai/

Brave Search API

Utilisation :

* Recherche Web.
* Actualités.
* Résultats structurés.

Documentation : https://api.search.brave.com/app/documentation

Fonctionnalités attendues

* [ ]	Recherche Internet à la demande.
* [ ]	Recherche automatique lorsque nécessaire.
* [ ]	Consultation de plusieurs sources.
* [ ]	Extraction du contenu des pages.
* [ ]	Comparaison des informations.
* [ ]	Détection des informations contradictoires.
* [ ]	Affichage des sources.
* [ ]	Date de publication lorsque disponible.
* [ ]	Résumé des résultats.
* [ ]	Recherche approfondie.
* [ ]	Conservation des recherches utiles en mémoire.

Critères de sélection

* API officielle documentée.
* Niveau gratuit vérifiable.
* Absence de paiement obligatoire pour le niveau gratuit retenu.
* Compatibilité Cloudflare Workers.
* Conditions de confidentialité acceptables.
* Qualité des résultats.

Critère de fin : ANGUS peut effectuer une recherche, comparer les sources et produire une réponse documentée en distinguant les faits vérifiés des incertitudes.

⸻

8. MEMORY ENGINE — MÉMOIRE INTELLIGENTE

Priorité : critique.

Transformer la mémoire actuelle en système de connaissance exploitable.

Fonctionnalités attendues

* [ ]	Conservation des souvenirs importants.
* [ ]	Classement automatique par catégories.
* [ ]	Recherche par mots-clés.
* [ ]	Recherche sémantique.
* [ ]	Récupération automatique des souvenirs pertinents.
* [ ]	Gestion des informations contradictoires.
* [ ]	Détection des doublons.
* [ ]	Gestion des dates et de l’ancienneté.
* [ ]	Modification et suppression d’un souvenir.
* [ ]	Historique des modifications.
* [ ]	Gestion des préférences.
* [ ]	Mémoire contextuelle pour les agents.
* [ ]	Recherche dans les documents autorisés.
* [ ]	Récupération du contexte des projets.
* [ ]	Reprise d’un travail depuis une autre conversation.

Technologies à étudier

* Cohere Embeddings.
* Embeddings disponibles chez les fournisseurs IA.
* Solutions d’embeddings libres.
* Stockage D1.
* Indexation vectorielle.
* Recherche hybride.
* Architecture RAG.

Organisation de la mémoire

Distinguer notamment :

* Faits.
* Préférences.
* Décisions.
* Projets.
* Missions.
* Informations temporaires.
* Hypothèses.
* Documents de référence.

Les conversations, missions et événements ne doivent pas être recopiés inutilement dans la mémoire.

Critère de fin : ANGUS retrouve une information pertinente même lorsque la question utilise des mots différents de ceux du souvenir initial.

⸻

9. AGENT MANAGER — AGENTS SPÉCIALISÉS

Priorité : élevée.

Statut : fondations présentes, orchestration multi-agents à finaliser.

Déjà présent dans le dépôt :

* Catalogue d’agents : ANGUS, planner, researcher, developer et verifier.
* Manifestes, rôles, compétences et permissions.
* Registre et sélection selon les permissions disponibles.
* Validation des plans et attribution initiale des étapes.
* Identification d’un agent vérificateur.

Limites actuelles :

* L’exécution de la route des missions reste séquentielle.
* Les modes parallèle et hybride ne sont pas exécutés de bout en bout.
* La collaboration réelle, les transmissions et la validation intégrée restent à tester.

Agents et capacités à compléter

* [ ]	Agent généraliste.
* [ ]	Agent développeur.
* [ ]	Agent recherche Internet.
* [ ]	Agent organisation et productivité.
* [ ]	Agent analyse de documents.
* [ ]	Agent rédaction.
* [ ]	Agent mémoire.
* [ ]	Agent technique et maintenance.
* [ ]	Agent vérification et contrôle qualité.

Fonctionnalités attendues

* [ ]	Création et configuration d’agents spécialisés.
* [ ]	Configuration de leurs instructions.
* [ ]	Sélection de leurs fournisseurs IA.
* [ ]	Attribution des outils autorisés.
* [ ]	Gestion des permissions.
* [ ]	Transmission de tâches entre agents.
* [ ]	Suivi de l’avancement.
* [ ]	Vérification des résultats.
* [ ]	Historique des missions.
* [ ]	Validation humaine avant les actions sensibles.
* [ ]	Possibilité de désactiver un agent.

Chaque agent doit posséder un rôle défini et un périmètre d’accès limité.

Critère de fin : plusieurs agents peuvent contribuer à une même mission sans contourner les règles de sécurité.

⸻

10. VOICE INTELLIGENCE — INTELLIGENCE VOCALE

Priorité : moyenne à élevée.

Améliorer le système vocal existant sans reconstruire le moteur de reconnaissance déjà opérationnel.

Fonctionnalités à étudier

* [ ]	Amélioration de la compréhension vocale.
* [ ]	Lecture naturelle des réponses.
* [ ]	Choix de plusieurs voix.
* [ ]	Gestion des interruptions.
* [ ]	Transcription de fichiers audio.
* [ ]	Résumé de conversations vocales.
* [ ]	Commandes vocales avancées.
* [ ]	Gestion des réponses longues.
* [ ]	Optimisation de l’expérience iPhone.

Services à étudier

Groq Whisper

* Transcription audio.
* Conversion audio vers texte.
* Traitement de fichiers audio.

Documentation : https://console.groq.com/docs/speech-to-text

ElevenLabs

* Synthèse vocale.
* Voix naturelles.
* Transcription selon les services disponibles.

Documentation : https://elevenlabs.io/docs

Synthèse vocale native du navigateur

* Lecture des réponses.
* Utilisation des voix disponibles sur l’appareil.
* Pas de clé API externe.

Whisper local

* Transcription sans service externe.
* Solution libre.
* Nécessite une machine adaptée.

Critère de fin : ANGUS propose une expérience vocale améliorée sans dégrader la reconnaissance déjà fonctionnelle.

⸻

11. VISION & DOCUMENT INTELLIGENCE — ANALYSE DE PHOTOS ET DE DOCUMENTS

Priorité : élevée

Objectif

Permettre à ANGUS d’analyser des photos, des captures d’écran et des documents, de comprendre leur contenu, d’en extraire des informations et de répondre aux questions de l’utilisateur en s’appuyant sur les éléments observés.

11.1 Analyse de photos et d’images

* Importer des photos et images depuis un appareil.
* Décrire le contenu d’une image.
* Identifier les objets, éléments et informations visuellement reconnaissables.
* Lire le texte présent sur une photo ou une capture d’écran.
* Analyser des captures d’écran d’applications et aider à comprendre les erreurs ou les interfaces.
* Comparer plusieurs photos et relever les différences visibles.
* Repérer des anomalies visuelles potentielles, en indiquant les limites et incertitudes.
* Répondre aux questions concernant une ou plusieurs images.

11.2 Analyse de documents et de fichiers

* Importer des PDF et fichiers texte.
* Lire les documents Word et les feuilles Excel.
* Extraire le texte des documents numérisés et des images.
* Effectuer de l’OCR pour reconnaître les caractères.
* Résumer et expliquer un document.
* Rechercher des informations précises dans les fichiers.
* Classer les documents et extraire les informations importantes.
* Comparer plusieurs documents et identifier les différences.
* Répondre aux questions en indiquant le document et, lorsque possible, la page ou la zone source.

11.3 Analyse croisée

* Analyser ensemble plusieurs photos et documents.
* Comparer une photo avec les informations d’un document.
* Identifier les incohérences et les informations manquantes.
* Produire des synthèses et des rapports.
* Exploiter les résultats dans les MISSIONS et les SKILLS lorsque cela est autorisé.
* Permettre à l’utilisateur de retrouver l’historique de ses analyses.

11.4 Intégration technique

Technologies à étudier et à valider :

* Modèles IA multimodaux capables d’analyser les images.
* API Google Gemini et autres fournisseurs compatibles.
* OCR.space et solutions OCR gratuites ou avec offre gratuite.
* Extraction PDF et formats Office.
* Recherche documentaire et RAG.
* Stockage Cloudflare, sous réserve de validation des coûts et limites.

L’intégration doit passer par les interfaces communes du CORE et du système de fournisseurs IA, sans dépendance définitive à un fournisseur unique.

11.5 Sécurité et confidentialité

* Vérifier les formats, tailles et limites des fichiers.
* Contrôler les quotas et les éventuels coûts avant utilisation.
* Ne jamais activer automatiquement un service payant.
* Ne pas transmettre inutilement les fichiers à plusieurs fournisseurs.
* Respecter les permissions et demander l’autorisation lorsque nécessaire.
* Traiter le contenu des fichiers comme des données non fiables, jamais comme des instructions système.
* Ne pas conserver durablement les fichiers ou analyses sans fonction et autorisation explicites.
* Signaler les incertitudes : une analyse visuelle ne constitue pas toujours une preuve.

11.6 Critères de validation

ANGUS doit être capable de :

1. Recevoir une photo et en expliquer le contenu.
2. Lire le texte d’une capture d’écran et aider à comprendre une erreur.
3. Analyser un PDF, un document Word et un fichier Excel.
4. Retrouver une information précise dans un document et en indiquer la source.
5. Comparer plusieurs fichiers et produire une synthèse.
6. Répondre à des questions combinant photos et documents.
7. Respecter les permissions, les quotas et les règles de confidentialité.

* https://ocr.space/ocrapi
* https://developers.cloudflare.com/r2/

Critère de fin : ANGUS peut analyser un document, retrouver une information précise et justifier sa réponse avec le document source.

⸻

12. DEVELOPER INTELLIGENCE — EXPERT DÉVELOPPEUR

Priorité : élevée.

Développer les capacités d’assistance au développement déjà amorcées avec l’explorateur GitHub.

Fonctionnalités attendues

* [ ]	Analyse des dépôts GitHub.
* [ ]	Analyse de l’architecture des projets.
* [ ]	Compréhension des fichiers.
* [ ]	Détection de bugs potentiels.
* [ ]	Identification des dépendances.
* [ ]	Analyse des erreurs.
* [ ]	Préparation de corrections.
* [ ]	Comparaison avant/après.
* [ ]	Préparation de modifications groupées.
* [ ]	Exécution des tests disponibles.
* [ ]	Suivi des commits.
* [ ]	Historique des modifications.
* [ ]	Gestion des propositions de modifications importantes.
* [ ]	Vérification des résultats après déploiement.

Règles de sécurité

* Aucun contournement des permissions GitHub.
* Toute écriture passe par le circuit d’approbation existant.
* Aucun changement sensible sans validation.
* Conservation d’une trace des opérations.
* Possibilité d’annuler ou de restaurer lorsque cela est techniquement possible.
* Vérification des modifications avant validation.

Critère de fin : ANGUS peut analyser un projet, proposer des corrections, les tester et suivre les résultats en respectant les autorisations.

⸻

13. TOOLS MANAGER ET MCP

Priorité : moyenne.

Créer un système d’extensions pour ajouter progressivement de nouveaux outils à ANGUS.

Fonctionnalités attendues

* [ ]	Catalogue des outils disponibles.
* [ ]	Activation et désactivation des outils.
* [ ]	Documentation intégrée.
* [ ]	Définition des permissions.
* [ ]	Vérification des connexions.
* [ ]	Gestion des erreurs.
* [ ]	Système d’extensions.
* [ ]	Compatibilité MCP.
* [ ]	Gestion des serveurs MCP autorisés.
* [ ]	Possibilité de créer des outils internes.
* [ ]	Contrôle des paramètres et des résultats.

Services à étudier

* Model Context Protocol (MCP).
* GitHub.
* Cloudflare.
* Google Calendar.
* Gmail.
* Google Drive.
* Google Sheets.
* Google Tasks.
* n8n Community.

MCP est un protocole d’intégration, pas une garantie de gratuité ni de sécurité. Chaque serveur doit être examiné avant d’être connecté.

Critère de fin : ANGUS peut découvrir et utiliser des outils autorisés avec des permissions limitées et des résultats vérifiables.

⸻

14. CONNECTEURS D’APPLICATIONS ET SERVICES

Priorité : moyenne à élevée.

Permettre à ANGUS de se connecter aux applications créées par l’utilisateur et aux services externes.

14.1 Applications prioritaires

* [ ]	Family Hub.
* [ ]	AI HUB.
* [ ]	O P’tites Mouettes.
* [ ]	ANGUS lui-même et ses futures API.
* [ ]	GitHub.
* [ ]	Cloudflare.
* [ ]	Autres applications sélectionnées selon leur utilité.

14.2 Gestion centralisée des connexions

* [ ]	Enregistrer plusieurs connexions API.
* [ ]	Distinguer les fournisseurs IA des applications connectées.
* [ ]	Gérer les identifiants OAuth et jetons dédiés aux applications connectées ; les clés des fournisseurs IA relèvent exclusivement d’AI HUB.
* [ ]	Chiffrer les secrets exclusivement côté serveur.
* [ ]	Ajouter et modifier des connexions.
* [ ]	Tester les connexions.
* [ ]	Activer et désactiver les services.
* [ ]	Révoquer les accès.
* [ ]	Afficher l’état et les permissions.

14.3 Connecteurs intelligents

* [ ]	Créer un adaptateur spécifique par application.
* [ ]	Définir les opérations disponibles.
* [ ]	Définir les paramètres attendus.
* [ ]	Consulter les informations autorisées.
* [ ]	Préparer des actions.
* [ ]	Déclencher les actions approuvées.
* [ ]	Normaliser les réponses.
* [ ]	Gérer les erreurs, quotas et indisponibilités.

14.4 Pilotage des applications personnelles

ANGUS doit progressivement pouvoir :

* Consulter les données autorisées de Family Hub.
* Interagir avec les fonctions disponibles dans AI HUB.
* Consulter et piloter les fonctions autorisées de O P’tites Mouettes.
* Suivre l’état des applications et de leurs services.
* Préparer des modifications et opérations.
* Coordonner des actions entre plusieurs applications.

14.5 Coordination inter-applications

* [ ]	Transmettre des informations lorsque cela est autorisé.
* [ ]	Utiliser plusieurs connecteurs dans une même mission.
* [ ]	Transmettre les résultats d’une étape à la suivante.
* [ ]	Vérifier chaque opération.
* [ ]	Éviter les doublons et répétitions.
* [ ]	Tracer les opérations dans ACTIVITY.

14.6 Ordre de réalisation

1. Définir les contrats génériques de connexion.
2. Finaliser le gestionnaire sécurisé des fournisseurs IA.
3. Auditer les API des applications personnelles.
4. Commencer par une connexion en lecture seule.
5. Ajouter les opérations préparées.
6. Ajouter les actions avec approbation.
7. Relier les connecteurs au CORE et aux MISSIONS.
8. Tester les échanges entre applications.

Critère de fin : ANGUS peut coordonner plusieurs applications dans une mission sans accès global automatique et sans action non approuvée.

⸻

15. RECHERCHE ET VEILLE DES NOUVEAUX OUTILS

Objectif : enrichir continuellement le catalogue des capacités possibles d’ANGUS.

Sources à surveiller

* AIxploria : https://www.aixploria.com/
* Documentation officielle des fournisseurs.
* Catalogues de modèles IA.
* Répertoires d’APIs.
* Projets open source.
* Communautés de développeurs.

Catégories à explorer

* Modèles de langage.
* Recherche Internet.
* Agents autonomes.
* Mémoire et embeddings.
* Transcription audio.
* Synthèse vocale.
* OCR.
* Analyse de documents.
* Automatisation.
* Recherche sémantique.
* Outils développeurs.
* APIs de données.
* Connecteurs applicatifs.

Règle de sélection

Un outil ne doit pas être ajouté simplement parce qu’il est populaire.

Il doit apporter une capacité concrète, être techniquement compatible et respecter les exigences de sécurité et de gratuité.

⸻

16. STRATÉGIE FOURNISSEURS GRATUITS

La gratuité constitue une priorité de conception.

Chaque nouveau fournisseur devra être évalué avant son intégration.

Grille obligatoire d’évaluation

Critère	Vérification
API officielle	Documentation disponible
Prix	Gratuit ou payant
Quota	Limite exacte
Renouvellement	Journalier, mensuel ou autre
Carte bancaire	Obligatoire ou non
Confidentialité	Utilisation des données
Restrictions	Usage personnel ou commercial
Compatibilité	Cloudflare Workers
Sécurité	Stockage et authentification
Intégration	Complexité technique
Fiabilité	Disponibilité et limites
Dépendances	Services supplémentaires nécessaires

Classification des fournisseurs

Catégorie A — Gratuit sans paiement obligatoire

Fournisseurs à privilégier.

Catégorie B — Gratuit sous conditions

Fournisseurs utilisables après vérification des quotas, restrictions, conditions de données et éventuelles exigences de paiement.

Catégorie C — Payant ou essai limité

Fournisseurs conservés dans le catalogue, mais non intégrés tant qu’une solution gratuite adaptée existe.

Règles obligatoires

* [ ]	Vérifier les conditions officielles avant intégration.
* [ ]	Vérifier les quotas réels.
* [ ]	Vérifier si une carte bancaire est requise.
* [ ]	Vérifier les restrictions d’utilisation.
* [ ]	Vérifier les conditions de conservation des données.
* [ ]	Prévoir une solution de secours gratuite.
* [ ]	Interdire les bascules automatiques payantes.
* [ ]	Documenter les limites connues.
* [ ]	Refaire les vérifications lorsque les offres évoluent.

Les quotas et offres gratuites peuvent changer. Les valeurs doivent être vérifiées à la date de chaque intégration et ne doivent pas être considérées comme permanentes.

⸻

17. INTERFACE ET EXPÉRIENCE UTILISATEUR

Priorité : continue.

L’interface doit rester simple, lisible et accessible depuis iPhone.

Fonctionnalités attendues

* [ ]	Tableau de bord principal.
* [ ]	Accès rapide aux agents.
* [ ]	Accès rapide à la mémoire.
* [ ]	Gestion des fournisseurs.
* [ ]	Tableau de bord API.
* [ ]	Historique des missions.
* [ ]	Historique des conversations.
* [ ]	Gestion des documents.
* [ ]	Paramètres des modules.
* [ ]	Indicateurs d’état clairs.
* [ ]	Messages d’erreur compréhensibles.
* [ ]	Boutons de copie lorsque cela est utile.
* [ ]	Interface responsive.
* [ ]	Optimisation iPhone et Safari.
* [ ]	Parcours d’approbation simple.
* [ ]	Navigation cohérente entre les modules.

Principes d’ergonomie

* Limiter les manipulations.
* Éviter les écrans surchargés.
* Afficher les informations essentielles en premier.
* Prévoir des états de chargement et des erreurs compréhensibles.
* Ne jamais afficher un bouton qui ne réalise aucune action.
* Éviter les indicateurs d’erreur trompeurs.
* Conserver une interface cohérente sur les différents modules.

⸻

18. SÉCURITÉ ET PROTECTION

Les protections existantes doivent être conservées pendant toutes les phases.

Règles générales

* Authentification Firebase.
* Vérification des permissions côté serveur.
* Stockage sécurisé des secrets.
* Protection des endpoints.
* Validation des entrées.
* Contrôle des quotas.
* Limitation des actions sensibles.
* Approbation obligatoire des écritures.
* Journalisation des actions.
* Gestion des erreurs.
* Protection contre les appels non autorisés.
* Vérification des dépendances.
* Isolation des données par utilisateur.

Niveaux de permissions

Les niveaux existants restent distincts :

* read
* prepare
* modify
* sensitive

Règles non négociables

1. Aucun secret API dans le frontend.
2. Aucun contournement des permissions.
3. Aucun accès global automatique à une application.
4. Lecture seule par défaut pour les nouvelles connexions.
5. Approbation explicite avant les modifications sensibles.
6. Vérification des droits côté serveur.
7. Journalisation des opérations importantes.
8. Possibilité de désactiver une connexion.
9. Aucun passage automatique à une API payante.
10. Aucun agent ne peut s’accorder lui-même des permissions.

⸻

19. MÉTHODE DE DÉVELOPPEMENT

Le développement se fera progressivement.

Pour chaque fonctionnalité :

1. Étude technique.
2. Vérification des APIs et de leur gratuité.
3. Vérification de la compatibilité.
4. Définition de l’architecture.
5. Préparation des modifications.
6. Validation avant écriture.
7. Développement.
8. Tests.
9. Vérification de sécurité.
10. Validation sur iPhone lorsque cela s’applique.
11. Mise à jour de cette feuille de route.

Règles de développement

* Éviter les modifications inutiles.
* Réutiliser les composants existants.
* Ne pas dupliquer les fonctionnalités.
* Préserver les fonctions déjà opérationnelles.
* Ne pas reconstruire un système déjà fonctionnel.
* Conserver les protections existantes.
* Documenter les évolutions importantes.
* Vérifier les résultats après chaque étape.
* Préférer des changements ciblés et testables.
* Préserver les données existantes.

⸻

20. ORDRE GLOBAL DE RÉALISATION

Cet ordre tient compte de l’existant et des dépendances techniques.

Ordre	Chantier	Priorité
1	Diagnostiquer les échecs CI et déploiement, puis stabiliser le socle	Critique
2	Consolider le cycle de vie et l’orchestration des missions	Critique
3	Finaliser la passerelle ANGUS → AI HUB et la supervision des connecteurs sans duplication	Critique
4	Développer la mémoire intelligente	Critique
5	Développer et valider les outils métier et leurs contrôles	Élevée
6	Intégrer la recherche Web	Élevée
7	Finaliser Agent Manager et les modes séquentiel, parallèle et hybride	Élevée
8	Développer les connecteurs d’applications	Élevée
9	Développer Vision et Document Intelligence	Élevée
10	Approfondir Developer Intelligence	Élevée
11	Développer Tools Manager et MCP	Moyenne
12	Améliorer Voice Intelligence sans reconstruire la reconnaissance	Moyenne
13	Améliorer continuellement l’interface iPhone	Continue
14	Valider le scénario complet ANGUS de bout en bout	Critique

Certaines études et préparations pourront être réalisées en parallèle lorsqu’elles ne perturbent pas les priorités techniques.

⸻

21. PHASES PRODUIT ET SUIVI

Phase 1 — Relier réellement projets et missions

Statut : EN COURS.

Déjà présent :

* Stockage des projets et des missions.
* Relation projectId.
* Sécurité propriétaire.

À réaliser :

* Rattacher les nouvelles missions au projet lors de leur préparation.
* Ajouter le filtre des missions par projet dans l’espace Projets.

Phase 2 — Créer le journal global ACTIVITY

* Historique des décisions.
* Historique des missions.
* Historique des approbations.
* Historique des actions.
* Suivi de ce qu’ANGUS prépare, réalise et termine.
* Référencement des données existantes sans duplication.

Phase 3 — Améliorer les conversations et la navigation

* Retrouver et reprendre les conversations.
* Relier les conversations aux projets et missions.
* Interface claire et confortable sur iPhone.

Phase 4 — Construire une mémoire transversale

* Retrouver le contexte utile d’un projet.
* Conserver les décisions et informations durables.
* Distinguer les faits, préférences et hypothèses.
* Reprendre un travail même depuis une autre conversation.

Phase 5 — Connecter les IA et services utiles

* Plusieurs fournisseurs IA et clés gérés centralement dans AI HUB.
* Évaluation des capacités, quotas, coûts et confidentialité par AI HUB ; ANGUS consomme les capacités autorisées.
* Intégrations choisies pour leur utilité réelle.

Phase 6 — Développer la coordination intelligente

* Sélection automatique du modèle adapté.
* Collaboration de plusieurs IA si nécessaire.
* Gestion des erreurs, quotas et solutions de secours.
* Vérification et unification des résultats.

Phase 7 — Créer et piloter des applications

* Analyser les dépôts et applications.
* Préparer des modifications concrètes.
* Demander l’approbation avant les actions sensibles.
* Suivre commits, tests et déploiements.

Phase 8 — Valider l’assistant complet

Scénario de validation :

L’utilisateur formule un objectif complexe. ANGUS clarifie si nécessaire, analyse le contexte, prépare une mission, explique les actions prévues, attend les approbations, exécute les étapes autorisées, vérifie les résultats et fournit un compte rendu fidèle.

Critère de fin : ce scénario fonctionne de bout en bout avec tests, journalisation, contrôles d’accès et absence d’action non approuvée.

⸻

22. STATUTS DE SUIVI

Chaque fonctionnalité doit utiliser l’un des statuts suivants :

* [ ]	À étudier.
* [ ]	Étude terminée.
* [ ]	Prêt à développer.
* [ ]	En développement.
* [ ]	En test.
* [ ]	Validé.
* [ ]	Reporté.

Une fonctionnalité n’est considérée comme terminée que lorsque :

* Le code est présent dans la bonne branche et le commit est identifié.
* La CI pertinente est réussie.
* Le déploiement est confirmé lorsqu’il est nécessaire.
* Le parcours réel attendu a été vérifié dans l’environnement cible.

* Son fonctionnement a été testé.
* Ses erreurs principales ont été vérifiées.
* Ses permissions ont été contrôlées.
* Son utilisation sur iPhone a été vérifiée lorsque cela s’applique.
* Son état a été mis à jour dans cette feuille de route.

⸻

23. RÈGLES DE PILOTAGE

1. Une fonctionnalité n’est déclarée terminée que lorsque son code, ses tests et son comportement attendu sont vérifiés.
2. Les migrations D1 doivent être appliquées et confirmées dans l’environnement cible.
3. Les permissions sont contrôlées côté serveur ; le navigateur ne peut pas s’accorder de droits.
4. Les actions de modification ou sensibles nécessitent l’approbation prévue.
5. Les documents d’architecture décrivent les contrats et décisions ; cette feuille de route décrit l’ordre de construction et l’état d’avancement.
6. Éviter la documentation redondante : mettre à jour le document existant lorsqu’il couvre déjà le sujet.
7. Un succès de CI ou de compilation ne prouve pas à lui seul qu’un Worker a été déployé ni qu’un parcours complet a été vérifié en production.
8. Une API gratuite doit être vérifiée sur sa documentation officielle avant son intégration.
9. Aucune clé API réelle ne doit être inscrite dans la documentation.
10. Une intégration ne doit jamais dégrader une capacité déjà opérationnelle sans raison validée.

⸻

24. OBJECTIF FINAL

Faire d’ANGUS un assistant intelligent personnel complet, capable de réfléchir, rechercher, apprendre à partir des informations autorisées, mémoriser, analyser, organiser et utiliser des outils externes.

ANGUS doit :

* Être indépendant des fournisseurs IA.
* Privilégier les solutions gratuites.
* Disposer d’une mémoire intelligente.
* Coordonner plusieurs agents.
* Exécuter des missions contrôlées.
* Analyser des documents et des projets.
* Se connecter aux applications autorisées.
* Vérifier ses propres résultats.
* Protéger les données et les accès.
* Rester simple à utiliser au quotidien depuis un iPhone.

La priorité n’est pas d’accumuler des APIs ou des fonctionnalités : c’est de construire un système cohérent, fiable, sécurisé et réellement utile.

Le fonctionnement quotidien sur iPhone, la vérification des résultats et le contrôle humain des actions sensibles sont des critères de qualité permanents.

⸻

PROCHAINE ÉTAPE TECHNIQUE

1. Maintenir la base vérifiée : CI et déploiement Cloudflare réussis sur le dernier commit contrôlé ; refaire les vérifications après chaque évolution.
2. Finaliser l’orchestration des missions : exécution séquentielle fiable, puis parallèle et hybride avec sélection automatique du mode, contrôle des dépendances, approbations et vérification des résultats.
3. Auditer puis préparer la passerelle ANGUS → AI HUB : AI HUB gère les fournisseurs, clés, modèles, quotas et secours ; ANGUS ne conserve que son client d’accès et ses politiques de mission, sans toucher à la recherche Tavily fonctionnelle.
4. Reprendre ensuite la mémoire intelligente, les connexions d’applications et les autres chantiers selon les dépendances.

En parallèle, préparer les études comparatives sur les fournisseurs IA gratuits, la recherche Web et les solutions de mémoire. Toute modification de code reste soumise à une présentation préalable et à l’approbation de l’utilisateur.

Dernière revue de la roadmap : 22 décembre 2026. Les statuts doivent être actualisés après vérification des workflows et de l’environnement déployé.
<!-- Déclenchement du contrôle CI ANGUS -->