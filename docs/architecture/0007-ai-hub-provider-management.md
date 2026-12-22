# 0007 — Gestion centralisée des fournisseurs IA dans AI HUB

- Statut : proposition d'architecture
- Périmètre : AI HUB, ANGUS et applications autorisées
- Principe : migration progressive, sans interruption des fonctions existantes

## 1. Décision d'architecture

AI HUB devient l'unique gestionnaire technique des fournisseurs et modèles IA de l'écosystème. ANGUS reste le cerveau d'orchestration : il choisit la compétence, l'agent, le contexte et le travail à effectuer. AI HUB choisit le fournisseur et le modèle autorisés, exécute l'appel IA et renvoie une réponse normalisée.

Les applications (Family Hub, O P'tites Mouettes, Repas2 et futures applications) adressent leurs demandes à ANGUS. Elles ne reçoivent jamais les clés des fournisseurs.

## 2. État constaté dans les dépôts

### ANGUS

- L'interface `index.html` possède déjà un panneau « Fournisseurs IA » : ajout d'une connexion, modèle, clé, priorité, activation/désactivation, fournisseur principal, test et suppression.
- L'API est `/api/v1/provider-connections`.
- Les connexions sont stockées dans D1, table `ai_provider_connections`, isolées par `user_id`.
- Les clés sont chiffrées côté Worker en AES-256-GCM, format versionné `v1`, avec `AI_PROVIDER_ENCRYPTION_KEY`. Le navigateur ne reçoit que des métadonnées et les quatre derniers caractères.
- Le registre ANGUS construit actuellement les adaptateurs Groq et OpenRouter depuis ces connexions. Il conserve aussi un chemin de secours historique par secrets Cloudflare.
- Tavily est présent dans le panneau ANGUS, mais il s'agit de la recherche web et non d'un fournisseur de génération IA. Il reste dans ANGUS pendant cette migration, conformément à la décision de ne pas perturber la recherche existante.

### AI HUB

- L'interface `index.html` propose actuellement un sélecteur de fournisseur et de modèle dans le composeur de conversation. Ce sélecteur n'est pas un écran d'administration : aucun formulaire de gestion des connexions n'a été constaté.
- Le Worker `worker.js` contient un catalogue statique `AI_PROVIDERS` et lit les clés dans les variables/secrets Cloudflare.
- L'authentification standard repose sur des jetons Firebase. La route existante `/family-hub/assistant` utilise un jeton de service dédié, mais ne constitue pas à elle seule une délégation d'identité utilisateur.
- Gemini est déclaré dans le catalogue mais son appel est actuellement refusé comme non activé.

## 3. Évolution de l'interface AI HUB

Ajouter une section d'administration « Gestion IA », distincte du sélecteur fournisseur/modèle du composeur, avec les vues suivantes :

1. **Fournisseurs** : ajouter, modifier les métadonnées, tester, activer/désactiver et supprimer une connexion.
2. **Modèles** : catalogue par fournisseur, capacités prises en charge, statut de disponibilité et modèles autorisés.
3. **Routage** : fournisseur principal, ordre de secours, règles de bascule et contraintes de coût.
4. **Applications & accès** : autoriser explicitement ANGUS et chaque application à utiliser des connexions ou modèles déterminés.
5. **Consommation** : appels, erreurs, quotas connus, coûts éventuels et historique par application/utilisateur.
6. **Sécurité** : état des secrets, dates de rotation, permissions et journal des changements.

L'interface de conversation doit charger les fournisseurs et modèles disponibles depuis l'API AI HUB au lieu de maintenir une seconde liste statique dans le navigateur.

## 4. Données à transférer depuis ANGUS

Transférer les métadonnées utiles des connexions : identifiant source, fournisseur, nom d'affichage, modèle, priorité, statut, indicateur principal, résultat et date du dernier test, dates de création/mise à jour, propriétaire et périmètre d'accès.

Les secrets doivent être transférés par un mécanisme serveur-à-serveur contrôlé. Les clés sont actuellement chiffrées dans ANGUS avec AES-256-GCM et un secret maître distinct du contenu de la base. La migration devra déchiffrer côté Worker ANGUS puis rechiffrer immédiatement côté Worker AI HUB avec le secret maître AI HUB. Aucun secret en clair ne doit passer par le navigateur, les journaux, un fichier exporté ou un commit.

Ne pas supprimer les enregistrements ANGUS avant vérification de chaque connexion migrée, testée et utilisable depuis AI HUB. Prévoir un identifiant source et une migration idempotente pour éviter les doublons.

## 5. Modèle de données cible

Séparer au minimum :

- **Provider** : définition technique du fournisseur (identifiant, libellé, endpoint, protocole, capacités).
- **Provider model** : identifiant du modèle, fournisseur, capacités, disponibilité et métadonnées.
- **Provider credential/connection** : secret chiffré, propriétaire, statut, date de test et métadonnées de connexion.
- **Application grant** : application autorisée, connexion/modèles accessibles, opérations autorisées et limites.
- **Routing policy** : ordre principal/secours, conditions de bascule, plafond de coût et autorisation explicite des fournisseurs payants.
- **Usage event** : application, utilisateur délégué, fournisseur/modèle réellement utilisé, durée, statut, consommation renvoyée par le fournisseur et motif de fallback.

Les identifiants d'application doivent être stables (par exemple `angus`, `family-hub`, `opm`, `repas2`). Les données et quotas doivent être cloisonnés par application et, lorsque pertinent, par utilisateur. Une connexion partagée à l'échelle de l'écosystème doit être explicitement autorisée ; elle ne doit pas être implicite.

## 6. Contrat ANGUS → AI HUB

Créer une API versionnée, par exemple `POST /api/v1/ai/complete`, avec :

- identité du service appelant, authentifiée côté serveur ;
- contexte utilisateur délégué, signé ou validé par un mécanisme de confiance ;
- identifiant de requête/traçabilité ;
- messages et consignes système ;
- capacités requises et contraintes facultatives de fournisseur/modèle ;
- autorisation explicite d'un éventuel usage payant ;
- format de réponse et mode streaming.

Réponse normalisée : contenu, fournisseur et modèle sélectionnés, usage disponible, identifiant de requête et informations de fallback non sensibles. Les erreurs doivent être structurées (code, réessayable ou non, fournisseur concerné), sans divulguer de secret.

Ne jamais faire confiance à un `userId` fourni seul dans le corps de la requête. AI HUB doit authentifier ANGUS comme service, puis vérifier le contexte utilisateur délégué et les droits de l'application. Un jeton de service partagé ne suffit pas à garantir l'isolation utilisateur.

## 7. Routage et règles de secours

- Choisir uniquement parmi les connexions actives, testées et autorisées pour l'application.
- Respecter les capacités requises par la tâche (texte, vision, outils, etc.).
- Déclencher le fallback sur les erreurs éligibles (limitation de débit, indisponibilité, timeout), avec une limite de tentatives.
- Ne jamais basculer automatiquement vers un fournisseur payant sans autorisation explicite et plafond configuré.
- Ne pas considérer une erreur d'authentification ou une requête invalide comme un motif de fallback.
- Tracer le fournisseur et le modèle réellement utilisés, sans enregistrer le contenu sensible inutilement.

## 8. Migration progressive

1. Finaliser le contrat et le modèle de données AI HUB.
2. Ajouter le stockage sécurisé et les API d'administration AI HUB, sans changer le chemin de génération actuel.
3. Ajouter l'onglet « Gestion IA » et charger le catalogue depuis le Worker.
4. Migrer une première connexion ANGUS avec vérification et test, sans supprimer la source.
5. Ajouter l'adaptateur ANGUS vers AI HUB compatible avec l'interface `AIProvider` actuelle.
6. Faire passer conversation, planification de mission et exécution de mission par cet adaptateur.
7. Tester Groq, OpenRouter, 429, 5xx, timeout, erreurs d'authentification et fallback.
8. Étendre progressivement les autorisations aux applications.
9. Supprimer les chemins directs et secrets historiques d'ANGUS uniquement après validation complète.

## 9. Garde-fous

- Aucun changement de comportement de Tavily/recherche web dans cette migration.
- Aucune clé fournisseur dans le navigateur ou les dépôts Git.
- Aucun effacement de l'ancien stockage avant validation de la migration et procédure de retour arrière.
- Pas de fallback payant implicite.
- Aucun accès d'une application à une connexion fournisseur sans autorisation explicite.
- Les tests et résultats de déploiement doivent être vérifiés avant de déclarer une étape terminée.

## 10. Hors périmètre immédiat

La migration ne doit pas déplacer vers AI HUB la mémoire métier d'ANGUS, les agents, les compétences, les missions, les validations d'actions ou les connecteurs applicatifs. Ces éléments restent sous la responsabilité d'ANGUS.
