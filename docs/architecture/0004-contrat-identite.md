
# ANGUS — Contrat d'identité et de permissions

- Document : ARCH-0004
- Date de mise à jour : 13 décembre 2026
- Statut : Contrat de référence — socle implémenté

## 1. Objectif

Définir comment ANGUS authentifie un utilisateur, construit son identité interne et détermine ses permissions sans rendre le CORE dépendant de Firebase.

## 2. Principe général

Le fonctionnement repose sur quatre responsabilités :

1. Firebase Authentication authentifie l'utilisateur.
2. L'API vérifie le jeton Firebase côté serveur.
3. SECURITY construit et contrôle les données d'identité et de permissions.
4. Le CORE reçoit un contexte authentifié, sans recevoir le jeton Firebase.

Le navigateur ne décide jamais des permissions.

## 3. Vérification de l'identité

La vérification est implémentée dans :

`packages/security/src/firebase-token.ts`

La fonction `verifyFirebaseIdToken` vérifie notamment :

- La signature cryptographique.
- L'algorithme RS256.
- L'audience correspondant au projet Firebase.
- L'émetteur attendu.
- La présence des claims obligatoires.
- L'identifiant utilisateur.
- La date d'authentification.

Les clés publiques de vérification sont obtenues depuis le service Google prévu à cet effet.

Un jeton invalide, expiré ou destiné à un autre projet est refusé.

## 4. Identité authentifiée

Le contrat TypeScript est défini dans :

`packages/contracts/src/index.ts`

L'identité comprend :

- `userId` : identifiant unique de l'utilisateur.
- `issuer` : émetteur de l'identité vérifiée.
- `authenticatedAt` : date d'authentification.

Ces informations sont construites côté serveur après vérification cryptographique.

Elles ne sont jamais considérées comme fiables lorsqu'elles proviennent directement du navigateur.

## 5. Authentification par l'API

L'authentification des requêtes est implémentée dans :

`services/api/src/auth.ts`

L'API :

- Récupère le jeton dans l'en-tête Authorization.
- Attend le format Bearer.
- Vérifie la configuration du projet Firebase.
- Appelle le vérificateur de jeton SECURITY.
- Refuse la requête si la vérification échoue.

Le jeton n'est pas transmis au CORE.

## 6. Gestion des permissions

Les permissions sont définies dans le contrat partagé.

Les niveaux actuels sont :

- `read` : lecture.
- `prepare` : préparation.
- `modify` : modification.
- `sensitive` : action sensible.

Les permissions sont chargées depuis D1 par :

`services/api/src/permissions.ts`

Seules les permissions actives et non révoquées sont retenues.

Les permissions ne s'héritent pas automatiquement.

Une permission `read` ne donne pas accès à `modify` ou `sensitive`.

## 7. Contexte authentifié

La construction du contexte est réalisée dans :

`services/api/src/context.ts`

Le type `AuthenticatedContext` contient :

- `identity` : identité vérifiée côté serveur.
- `permissions` : permissions actives chargées depuis D1.

Le CORE reçoit ce contexte dans `CoreRequest`.

Il ne reçoit jamais :
- Le jeton Firebase.
- Une permission déclarée par le navigateur.
- Une identité non vérifiée.

## 8. Contrôles SECURITY

Le module `packages/security` fournit notamment :

- `isPermissionLevel`
- `isPermissionList`
- `hasPermission`
- `canPerformAction`
- `isAuthenticatedContext`
- `verifyFirebaseIdToken`

Les modifications et actions sensibles exigent une confirmation explicite dans le contrôle `canPerformAction`.

Les actions réelles doivent également respecter le mécanisme serveur d'approbation et d'exécution prévu par ANGUS.

La confirmation côté interface ne remplace jamais le contrôle serveur.

## 9. Règles de sécurité

- L'identité est vérifiée exclusivement côté serveur.
- Les permissions sont chargées depuis D1.
- Les permissions envoyées par le navigateur ne sont jamais fiables.
- Les jetons ne sont jamais transmis au CORE.
- Les secrets ne sont jamais exposés dans l'interface.
- Les erreurs d'authentification ne doivent pas révéler de données sensibles.
- Les actions sensibles doivent respecter les autorisations et approbations serveur.

## 10. Indépendance du CORE

Le CORE ne dépend pas directement de Firebase.

Il utilise uniquement les contrats internes définis dans `packages/contracts`.

Un changement futur de fournisseur d'identité devra préserver ces contrats autant que possible.

## 11. État d'implémentation

Au 13 décembre 2026 :

- Vérification des jetons Firebase : implémentée.
- Contrôle de signature et des claims : implémenté.
- Construction de l'identité authentifiée : implémentée.
- Authentification des requêtes API : implémentée.
- Chargement des permissions D1 : implémenté.
- Validation du contexte authentifié : implémentée.
- Contrôles des niveaux de permission : implémentés.
- Tests automatisés SECURITY : présents.

Le système constitue un socle fonctionnel. Les futures intégrations devront continuer à respecter ces règles.

## 12. Références

- ARCH-0002 : Structure du dépôt.
- ARCH-0003 : Contrat API / CORE.
- `packages/contracts/src/index.ts`
- `packages/security/src/firebase-token.ts`
- `packages/security/src/index.ts`
- `services/api/src/auth.ts`
- `services/api/src/context.ts`
- `services/api/src/permissions.ts`
