ADR-0005 — Vérification des jetons Firebase dans ANGUS

Statut

Accepté — décision d’architecture à implémenter.

Contexte

ANGUS utilise Firebase Authentication pour identifier ses utilisateurs.

L’API ANGUS fonctionne sur Cloudflare Workers. Elle doit donc vérifier les jetons Firebase sans dépendre d’un serveur Node.js externe.

La vérification doit être réalisée exclusivement côté serveur.

Décision

ANGUS utilisera la bibliothèque JavaScript jose pour vérifier les jetons d’identité Firebase.

La vérification devra notamment contrôler :

* La signature cryptographique du jeton.
* L’algorithme autorisé : RS256.
* L’identifiant de clé kid.
* La date d’expiration exp.
* La date d’émission iat.
* L’audience aud, correspondant au projet Firebase ANGUS.
* L’émetteur iss, correspondant au projet Firebase ANGUS.
* Le sujet sub, qui doit contenir un identifiant utilisateur non vide.
* La date d’authentification auth_time.

Les clés publiques Google seront récupérées depuis une source officielle et mises en cache en respectant les durées de validité communiquées par Google.

Flux d’authentification

1. Le navigateur obtient un jeton Firebase après connexion.
2. Il transmet ce jeton à l’API ANGUS via HTTPS.
3. L’API vérifie cryptographiquement le jeton.
4. L’API contrôle les revendications obligatoires.
5. L’API construit une identité authentifiée ANGUS.
6. ANGUS SECURITY détermine les permissions de l’utilisateur.
7. Le CORE reçoit uniquement un contexte authentifié construit côté serveur.

Sécurité

* Aucun jeton fourni par le navigateur ne sera considéré comme une identité fiable avant vérification.
* Les permissions ne seront jamais acceptées depuis le navigateur.
* Un jeton invalide, expiré ou destiné à un autre projet sera refusé.
* Les secrets et clés privées ne seront jamais intégrés au dépôt.
* Les erreurs d’authentification ne révéleront aucune information sensible.
* Le point de contrôle de révocation des jetons sera étudié séparément.

Tests obligatoires

* Jeton valide accepté.
* Signature invalide refusée.
* Jeton expiré refusé.
* Mauvaise audience refusée.
* Mauvais émetteur refusé.
* Identifiant utilisateur absent refusé.
* Algorithme non autorisé refusé.
* Clé publique inconnue refusée.

Conséquences

Cette architecture permet de vérifier les identités Firebase directement dans Cloudflare Workers, tout en conservant l’indépendance du CORE et de la couche SECURITY.

L’identifiant du projet Firebase ANGUS sera configuré avant l’implémentation réelle.