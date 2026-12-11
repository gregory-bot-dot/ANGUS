ADR-0006 — Stockage des permissions dans Cloudflare D1

* Statut : accepté
* Date : 11 décembre 2026
* Projet : ANGUS

1. Objectif

Définir un stockage fiable des permissions utilisateurs, contrôlé exclusivement par le serveur ANGUS.

2. Décision

Cloudflare D1 sera utilisé pour stocker les permissions attribuées aux utilisateurs authentifiés par Firebase.

L’identifiant utilisateur sera le userId vérifié par ANGUS à partir du jeton Firebase.

3. Modèle de permissions

ANGUS conserve quatre niveaux indépendants :

* read : consulter les informations.
* prepare : préparer une action sans l’exécuter.
* modify : effectuer une modification autorisée.
* sensitive : accéder aux actions sensibles, avec confirmation explicite supplémentaire.

Les permissions ne s’héritent pas automatiquement.

4. Structure des données

La table des permissions devra contenir :

* user_id : identifiant Firebase de l’utilisateur.
* permission : permission attribuée.
* granted_at : date d’attribution.
* granted_by : identifiant de l’autorité ayant attribué la permission.
* revoked_at : date de révocation, si applicable.

Une même permission ne pourra pas être attribuée plusieurs fois au même utilisateur.

Les permissions révoquées seront conservées pour assurer la traçabilité.

5. Règles de sécurité

* Seule l’API ANGUS peut lire ou modifier les permissions.
* Le navigateur ne peut jamais attribuer ses propres droits.
* Un utilisateur nouvellement authentifié ne reçoit aucune permission par défaut.
* Toute attribution ou révocation doit être contrôlée côté serveur.
* Les actions sensibles exigent une confirmation distincte.
* Les erreurs de stockage ne doivent jamais conduire à accorder des permissions.

6. Attribution initiale

La procédure d’attribution des premières permissions sera définie séparément.

Aucun compte ne sera automatiquement administrateur.

La création d’un premier compte autorisé devra passer par une procédure contrôlée et vérifiable.

7. Évolutivité

Le modèle devra permettre :

* L’ajout de nouveaux utilisateurs.
* L’attribution et la révocation de permissions.
* La traçabilité des changements.
* L’évolution future vers des rôles et des autorisations plus détaillés.

8. Conséquence

La prochaine étape sera de définir le schéma SQL D1, puis son intégration dans ANGUS SECURITY et l’API.

La base ne sera connectée à la production qu’après validation des tests.