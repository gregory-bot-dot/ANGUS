
# ADR-0004 — Authentification Firebase

- Statut : accepté
- Date : 11 décembre 2026
- Projet : ANGUS

## 1. Décision

ANGUS utilisera Firebase Authentication pour gérer l'identité des utilisateurs.

Le mécanisme initial sera une connexion par adresse e-mail et mot de passe.

ANGUS disposera de son propre projet Firebase, indépendant des autres applications.

## 2. Responsabilités

Firebase Authentication assurera :
- La création des comptes.
- La connexion des utilisateurs.
- La gestion des sessions.
- La délivrance des jetons d'identité.

## 3. Sécurité côté serveur

L'API ANGUS devra :
- Vérifier le jeton Firebase reçu.
- Contrôler sa signature et sa validité.
- Vérifier son émetteur et son projet d'origine.
- Identifier l'utilisateur authentifié.
- Ne jamais faire confiance à un identifiant ou à des permissions transmis librement par le navigateur.

Les autorisations seront contrôlées côté serveur par ANGUS SECURITY.

## 4. Indépendance

Le projet Firebase d'ANGUS sera distinct de ceux utilisés par AI HUB, Family Hub et les autres applications.

## 5. Points à définir avant implémentation

- Création du projet Firebase ANGUS.
- Configuration de Firebase Authentication.
- Méthode de vérification des jetons compatible avec Cloudflare Workers.
- Stockage et attribution des permissions.
- Gestion des sessions et déconnexion.

Aucun secret ne sera intégré au dépôt GitHub.

## 6. Conséquence

L'identité des utilisateurs sera gérée par Firebase Authentication, tandis que les décisions d'autorisation resteront sous le contrôle du serveur ANGUS.
