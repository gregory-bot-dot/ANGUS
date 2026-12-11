
# ARCH-0004 — Contrat d'identité ANGUS

- Date : 11 décembre 2026
- Statut : proposition de fondation

## 1. Objectif

Définir comment ANGUS identifie un utilisateur authentifié sans rendre le CORE dépendant de Firebase.

## 2. Principe

Firebase Authentication vérifie l'identité de l'utilisateur.

L'API ANGUS vérifie le jeton Firebase avant toute transmission au CORE.

ANGUS SECURITY contrôle ensuite les autorisations applicables.

Le CORE ne reçoit jamais directement un jeton Firebase.

## 3. Identité authentifiée

Une identité vérifiée doit contenir :

- userId : identifiant unique de l'utilisateur.
- issuer : fournisseur ayant authentifié l'utilisateur.
- authenticatedAt : date de vérification de l'identité.

Ces informations sont construites exclusivement côté serveur après vérification du jeton.

## 4. Responsabilités

### Firebase Authentication
- Authentifier l'utilisateur.
- Délivrer un jeton d'identité.

### API ANGUS
- Recevoir le jeton.
- Vérifier sa signature et sa validité.
- Vérifier son origine et son audience.
- Construire l'identité authentifiée.

### ANGUS SECURITY
- Déterminer les permissions accordées.
- Vérifier les autorisations avant chaque action.
- Exiger une validation supplémentaire pour les actions sensibles.

### ANGUS CORE
- Recevoir une demande accompagnée d'un contexte authentifié.
- Ne jamais décider seul de l'identité ou des droits de l'utilisateur.

## 5. Règles de sécurité

- Une identité transmise par le navigateur n'est jamais considérée comme vérifiée.
- Les permissions reçues directement du navigateur sont ignorées.
- Un jeton invalide, expiré ou destiné à un autre projet est refusé.
- Les permissions sont déterminées côté serveur.
- Les jetons et secrets ne sont jamais journalisés.

## 6. Évolutivité

Le contrat doit permettre de remplacer Firebase ultérieurement sans modifier le CORE.

## 7. Prochaine étape

Définir le contrat TypeScript de l'identité authentifiée et son intégration avec ANGUS SECURITY.
