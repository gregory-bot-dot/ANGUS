ANGUS

Assistant intelligent personnel et orchestrateur

ANGUS est un assistant IA personnel conçu pour comprendre des objectifs, raisonner, planifier des missions, mobiliser des compétences et agir sur des outils externes avec l’autorisation de l’utilisateur.

Principes fondamentaux

* Autonomie progressive et contrôlée.
* Architecture modulaire et évolutive.
* Mémoire persistante.
* Intelligence multi-modèles et multi-fournisseurs.
* Sécurité et validation explicite des actions sensibles.
* Autonomie fonctionnelle d’ANGUS, avec centralisation progressive des fournisseurs IA via AI HUB comme architecture cible.

Architecture

1. Angus Core

Cœur central : compréhension, raisonnement, décisions et orchestration.

2. Angus Memory

Mémoire persistante : connaissances, projets, décisions et historique utile.

3. Angus Missions

Planification, découpage, exécution et suivi des missions.

4. Angus Skills

Compétences spécialisées mobilisables selon les besoins.

5. Angus Connect

Connexions aux API, services externes, GitHub et Cloudflare.

6. Angus Home

Interface personnelle accessible sur iPhone, iPad et ordinateur via une PWA.

Architecture ANGUS / AI HUB

ANGUS conserve son rôle de cerveau opérationnel : CORE, mémoire, missions, agents, compétences, permissions et vérification des résultats.

AI HUB a vocation à devenir la passerelle IA commune : fournisseurs et modèles, clés API, tests de connexion, quotas, disponibilité et mécanismes de secours. Les clés restent exclusivement côté serveur.

État actuel : ANGUS appelle encore directement ses connexions Groq/OpenRouter et son intégration Tavily. AI HUB n’est pas encore la passerelle obligatoire des appels IA d’ANGUS.

Migration prévue progressivement, sans interrompre la recherche Web actuellement fonctionnelle. Les connexions directes existantes ne seront retirées qu’après validation de bout en bout du relais AI HUB.

Écosystème applicatif cible

Family Hub, O P'tites Mouettes, Repas2 et les futures applications autorisées auront vocation à transmettre leurs demandes à ANGUS. ANGUS restera le coordinateur : il comprend la demande, applique les compétences métier, contrôle les permissions, sollicite AI HUB pour les capacités IA nécessaires, vérifie le résultat et le renvoie à l'application.

Chaque application conserve ses données, son interface et ses règles métier. Aucun accès global aux données n'est accordé à ANGUS : les échanges sont limités par application et par permission. Les clés des fournisseurs restent exclusivement côté serveur dans AI HUB.

Cette intégration est progressive et n'est pas encore déployée dans les applications.

Infrastructure cible

* Dépôt privé GitHub : gregory-bot-dot/ANGUS
* Branche principale : main
* Déploiement : Cloudflare
* Interface : application web progressive (PWA)
* Intelligence : architecture multi-fournisseurs d’IA

Les choix techniques détaillés seront définis avant l’implémentation des modules.

Sécurité

* Authentification obligatoire.
* Protection des secrets et clés API.
* Validation explicite avant toute action sensible.
* Journalisation des actions importantes.
* Séparation entre raisonnement, préparation et exécution.

Ordre de développement

1. Fondation technique
2. Angus Core
3. Angus Memory
4. Angus Missions
5. Angus Skills
6. Angus Connect
7. Angus Home
8. Tests et autonomie progressive