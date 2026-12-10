ANGUS — Contrat entre l’API et le CORE

Document : ARCH-0003
Date : 10 décembre 2026
Statut : Proposition de fondation

1. Objectif

Définir un contrat stable entre l’API ANGUS et son moteur central CORE.

Ce contrat doit fonctionner indépendamment du fournisseur IA, de l’interface et des futurs modules.

2. Principe général

Le chemin d’une demande est le suivant :

1. L’utilisateur transmet une demande à l’API.
2. L’API vérifie son identité et ses autorisations.
3. L’API valide et normalise la demande.
4. Le CORE reçoit une demande structurée.
5. Le CORE traite la demande et retourne un résultat.
6. L’API transmet la réponse à l’interface.

L’interface ne communique jamais directement avec le CORE.

3. Première API publique

Préfixe : /api/v1

Vérification du service

GET /api/v1/health

Permet de vérifier que l’API fonctionne.

La réponse ne doit exposer aucune information confidentielle.

Transmission d’une demande

POST /api/v1/requests

Entrée initiale :

* message : texte de la demande.
* conversationId : identifiant facultatif de conversation.

L’identité de l’utilisateur et ses permissions sont déterminées côté serveur. Elles ne sont jamais considérées comme fiables lorsqu’elles proviennent directement du navigateur.

4. Contrat interne transmis au CORE

Chaque demande interne contient :

* requestId : identifiant unique de la requête.
* userId : utilisateur authentifié.
* message : contenu de la demande.
* conversationId : contexte de conversation éventuel.
* permissions : autorisations vérifiées par l’API.
* createdAt : date de création.

Le CORE reçoit uniquement les informations nécessaires à son traitement.

5. Contrat de réponse du CORE

Chaque réponse contient :

* requestId : identifiant de la requête d’origine.
* status : état du traitement.
* message : réponse destinée à l’utilisateur.
* metadata : informations techniques facultatives.

Les états initiaux sont :

* success
* error

Les états de mission plus avancés seront définis ultérieurement.

6. Gestion des erreurs

Les erreurs doivent être structurées et compréhensibles.

Codes initiaux :

* UNAUTHORIZED : utilisateur non authentifié.
* FORBIDDEN : permission insuffisante.
* INVALID_REQUEST : demande invalide.
* CORE_ERROR : erreur interne du moteur.
* INTERNAL_ERROR : erreur serveur inattendue.

Aucune erreur ne doit exposer de clé, de secret ou de donnée privée.

7. Règles de sécurité

* L’API reste responsable de l’authentification.
* Le CORE ne fait pas confiance aux permissions non vérifiées.
* Les données reçues sont validées.
* Les identifiants sont contrôlés côté serveur.
* Les erreurs sont journalisées sans enregistrer inutilement des données sensibles.
* Une action sensible exige une autorisation et une confirmation adaptées.

8. Indépendance du CORE

Le CORE ne dépend pas :

* De Cloudflare Workers.
* De Cloudflare Pages.
* D’une base de données particulière.
* D’un fournisseur IA particulier.
* D’un framework d’interface.

Il reçoit des données structurées et retourne des résultats structurés.

9. Périmètre initial

Ce contrat définit uniquement les échanges fondamentaux.

Il ne met pas encore en place :

* La mémoire persistante.
* Le routage entre modèles IA.
* Les Skills.
* Les agents.
* Les missions autonomes.
* Les automatisations.

Ces fonctionnalités seront ajoutées progressivement sans casser le contrat initial.

10. Prochaine étape

Créer le premier CORE exécutable, indépendant de l’API, avec des tests vérifiant ses entrées, ses sorties et ses erreurs.