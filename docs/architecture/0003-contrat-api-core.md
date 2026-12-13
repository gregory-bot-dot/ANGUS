
# ANGUS — Contrat entre l’API et le CORE

- Document : ARCH-0003
- Date de mise à jour : 13 décembre 2026
- Statut : Contrat de référence — socle implémenté

## 1. Objectif

Définir les échanges entre l'API ANGUS et son moteur central CORE.

Ce contrat garantit une séparation entre :
- L'authentification et les autorisations.
- Le traitement central des demandes.
- Les fournisseurs d'intelligence artificielle.
- L'interface utilisateur.

## 2. Principe général

Le traitement d'une demande suit ce chemin :

1. L'utilisateur transmet une demande à l'API.
2. L'API vérifie son identité.
3. L'API charge ses permissions depuis le serveur.
4. L'API valide et normalise la demande.
5. L'API construit un contexte authentifié.
6. Le CORE valide la demande et sélectionne les Skills adaptées.
7. L'API sollicite le fournisseur IA configuré.
8. L'API retourne une réponse structurée à l'interface.

L'interface ne communique jamais directement avec le CORE.

## 3. API publique initiale

Préfixe : `/api/v1`

### Vérification du service

`GET /api/v1/health`

Permet de vérifier que l'API fonctionne.

La réponse expose uniquement les informations générales du service.

### Transmission d'une demande

`POST /api/v1/requests`

Entrée :

- `message` : texte de la demande.
- `conversationId` : identifiant facultatif de conversation.

L'identité et les permissions ne sont jamais acceptées comme fiables depuis le navigateur.

L'API les construit exclusivement côté serveur.

Les autres routes, notamment MEMORY et les approbations d'actions, possèdent leurs propres traitements et ne sont pas détaillées par ce contrat.

## 4. Contexte transmis au CORE

Le type `CoreRequest` est défini dans :

`packages/contracts/src/index.ts`

Sa structure est la suivante :

- `requestId` : identifiant unique de la requête.
- `context` : contexte authentifié construit côté serveur.
  - `identity.userId` : identifiant de l'utilisateur.
  - `identity.issuer` : fournisseur d'identité.
  - `identity.authenticatedAt` : date de vérification de l'identité.
  - `permissions` : permissions vérifiées.
- `message` : contenu de la demande.
- `conversationId` : contexte de conversation facultatif.
- `createdAt` : date de création.

Le CORE ne reçoit jamais directement le jeton Firebase.

## 5. Responsabilités de l'API

L'API est responsable de :

- Vérifier l'authentification.
- Charger les permissions depuis D1.
- Refuser les demandes non autorisées.
- Valider les entrées.
- Construire le contexte authentifié.
- Appeler le CORE.
- Sélectionner le fournisseur IA disponible.
- Appliquer le mécanisme de secours lorsque l'erreur le permet.
- Retourner une réponse structurée.

L'API reste la frontière de confiance du système.

## 6. Responsabilités du CORE

Le CORE est implémenté dans :

`packages/core/src/index.ts`

Sa fonction principale est `processRequest`.

Il doit :

- Vérifier la validité de la demande.
- Vérifier le contexte authentifié.
- Identifier les Skills pertinentes.
- Retourner un résultat structuré.
- Ne pas dépendre de l'interface.
- Ne pas dépendre d'un fournisseur IA particulier.

Le CORE constitue actuellement un socle de traitement et de validation. Il ne représente pas encore l'orchestrateur complet des missions autonomes.

## 7. Contrat de réponse

Le type `CoreResponse` définit :

- `requestId` : identifiant de la requête d'origine.
- `status` : état du traitement.
- `message` : réponse destinée à l'utilisateur.
- `metadata` : informations techniques facultatives.

Les états initiaux sont :

- `success`
- `error`

Les métadonnées peuvent notamment préciser l'étape de traitement, les Skills sélectionnées ou le fournisseur IA utilisé.

## 8. Fournisseurs IA

La sélection des fournisseurs est gérée côté API, indépendamment du CORE.

Les fournisseurs disposent d'une interface commune.

Le système actuel prévoit :
- Un fournisseur principal.
- Un fournisseur de secours lorsqu'il est configuré.
- Un basculement uniquement pour les erreurs considérées comme récupérables.

Le CORE ne doit pas contenir de logique propre à Groq, OpenRouter ou à un autre fournisseur.

Les clés API restent exclusivement côté serveur.

## 9. Gestion des erreurs

Les erreurs doivent être structurées et ne jamais exposer de secret.

Les codes de base définis dans les contrats sont :

- `UNAUTHORIZED` : utilisateur non authentifié.
- `FORBIDDEN` : permission insuffisante.
- `INVALID_REQUEST` : demande invalide.
- `CORE_ERROR` : erreur du moteur central.
- `INTERNAL_ERROR` : erreur serveur inattendue.

L'API utilise également des codes propres à ses services, notamment :

- `PERMISSIONS_UNAVAILABLE` : permissions impossibles à vérifier.
- `AI_PROVIDER_UNAVAILABLE` : aucun fournisseur IA utilisable.

Ces codes peuvent évoluer avec les services sans modifier le contrat fondamental du CORE.

## 10. Règles de sécurité

- L'API reste responsable de l'authentification.
- Les permissions sont chargées côté serveur.
- Le CORE vérifie la structure du contexte reçu.
- Les données reçues sont validées.
- Les erreurs ne doivent exposer aucun secret.
- Les actions sensibles exigent les autorisations et confirmations adaptées.
- Aucun composant ne doit contourner SECURITY.

## 11. Indépendance du CORE

Le CORE ne doit pas dépendre :

- De Cloudflare Workers.
- De Cloudflare Pages.
- De Firebase.
- D'une base de données particulière.
- D'un fournisseur IA particulier.
- D'un framework d'interface.

Il reçoit des données structurées et retourne des résultats structurés.

## 12. État d'implémentation

Au 13 décembre 2026 :

- Contrats TypeScript : présents.
- CORE initial : implémenté et testé.
- Validation du contexte authentifié : présente.
- Sélection des Skills : présente.
- Authentification côté API : présente.
- Chargement des permissions : présent.
- Appel des fournisseurs IA : présent.
- Mécanisme de secours fournisseur : présent.
- Tests automatisés : présents.

L'orchestration complète des missions, des agents et des outils reste à construire.

## 13. Règle d'évolution

Toute modification du contrat doit :

1. Mettre à jour les types partagés.
2. Préserver la séparation API / CORE.
3. Ajouter ou adapter les tests.
4. Vérifier la compatibilité avec SECURITY.
5. Mettre à jour cette documentation.

Le contrat ne doit pas être modifié uniquement pour répondre à une particularité d'un fournisseur IA.

## 14. Références

- ARCH-0002 : Structure du dépôt et contrats internes.
- ARCH-0004 : Contrat d'identité ANGUS.
- `packages/contracts/src/index.ts`
- `packages/core/src/index.ts`
- `services/api/src/index.ts`
