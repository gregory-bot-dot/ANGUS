
# ANGUS — Contrat SKILLS et TOOLS

- Document : ARCH-0005
- Date de mise à jour : 13 décembre 2026
- Statut : Contrat de référence — fondations implémentées

## 1. Objectif

Définir le fonctionnement des compétences (SKILLS) et des outils (TOOLS) d'ANGUS.

Les SKILLS décrivent les capacités spécialisées du système.
Les TOOLS permettent de réaliser des opérations concrètes.

Les deux composants doivent rester indépendants et respecter SECURITY.

## 2. Principes

- Une compétence ne constitue pas une autorisation.
- Un outil ne peut pas être utilisé sans autorisation.
- Une compétence ne peut demander que des outils déclarés.
- Les permissions sont vérifiées côté serveur.
- Les actions sensibles nécessitent le mécanisme de validation prévu par ANGUS.

## 3. SKILLS — Manifeste

Le contrat est défini dans :

`packages/skills/src/manifest.ts`

Un manifeste comprend :

- `id` : identifiant unique.
- `name` : nom de la compétence.
- `description` : description.
- `version` : version au format MAJOR.MINOR.PATCH.
- `instructions` : instructions de la compétence.
- `tools` : identifiants des outils nécessaires.
- `permissions` : permissions requises.
- `tags` : catégories de recherche.
- `aliases` : synonymes facultatifs.

Les manifestes sont validés avant leur enregistrement.

Les identifiants et versions respectent les formats définis dans le validateur.

## 4. Registre des compétences

Le registre est implémenté dans :

`packages/skills/src/registry.ts`

Il permet :

- D'enregistrer une compétence.
- De refuser les manifestes invalides.
- De refuser les identifiants en doublon.
- De retrouver une compétence.
- De lister les compétences.
- De rechercher par catégories.
- De sélectionner selon un message.
- De filtrer selon les permissions.
- De supprimer une compétence.

Les données retournées sont copiées afin d'éviter les modifications externes du registre.

## 5. Sélection des compétences

La sélection est intégrée au CORE.

Fichiers concernés :

- `packages/core/src/skills.ts`
- `packages/core/src/index.ts`

La sélection prend en compte :

- Le contenu de la demande.
- Les catégories.
- Les synonymes.
- Les permissions accordées.
- L'accès aux outils déclarés.

La comparaison des termes ignore les différences de casse et les accents.

Une compétence nécessitant une permission non accordée ne doit jamais être sélectionnée.

## 6. Compétences initiales

Le catalogue par défaut est défini dans :

`packages/skills/src/catalog.ts`

Il contient actuellement :

- Organisation : préparation et structuration des objectifs.
- Recherche : analyse et organisation des informations.
- Rédaction : préparation de textes et documents.

Ces compétences ne déclenchent pas directement d'actions externes.

## 7. TOOLS — Manifeste

Le contrat est défini dans :

`packages/tools/src/manifest.ts`

Un manifeste comprend :

- `id` : identifiant unique.
- `name` : nom de l'outil.
- `description` : description.
- `requiredPermissions` : permissions nécessaires.

Un manifeste invalide est refusé.

Les permissions doivent appartenir aux niveaux définis par SECURITY.

## 8. Registre des outils

Le registre est implémenté dans :

`packages/tools/src/registry.ts`

Il permet :

- D'enregistrer un outil.
- De refuser les manifestes invalides.
- De refuser les doublons.
- De retrouver et lister les outils.
- De filtrer selon les permissions.
- De vérifier l'autorisation d'un outil.
- De supprimer un outil.

Les données retournées sont protégées contre les modifications externes.

## 9. Contrôle d'accès entre SKILLS et TOOLS

Le contrôle est implémenté dans :

`packages/core/src/tool-access.ts`

Avant de considérer une compétence utilisable, ANGUS vérifie :

1. Les permissions de la compétence.
2. L'existence des outils déclarés.
3. Les permissions nécessaires à chaque outil.
4. La nécessité d'une validation serveur pour les outils de modification ou sensibles.

Un outil inconnu ou non autorisé bloque l'accès à la compétence concernée.

Une validation côté interface ne remplace jamais un contrôle serveur.

## 10. Sécurité

Les règles suivantes sont obligatoires :

- Les permissions proviennent du contexte authentifié.
- Une compétence ne peut pas augmenter les permissions de l'utilisateur.
- Un outil ne peut pas s'autoriser lui-même.
- Les permissions ne s'héritent pas automatiquement.
- Les actions de modification et sensibles doivent respecter les approbations serveur.
- Aucun secret ne doit être placé dans un manifeste.
- Les instructions d'une compétence ne remplacent jamais les contrôles de sécurité.

## 11. État d'implémentation

Au 13 décembre 2026 :

- Manifeste SKILLS : implémenté.
- Validation des compétences : implémentée.
- Registre SKILLS : implémenté.
- Catalogue initial : implémenté.
- Sélection selon les messages : implémentée.
- Filtrage par permissions : implémenté.
- Manifeste TOOLS : implémenté.
- Registre TOOLS : implémenté.
- Contrôle d'accès SKILLS / TOOLS : implémenté.
- Tests automatisés : présents.

Les limites actuelles :

- Le registre d'outils ne constitue pas encore un moteur d'exécution.
- Les outils métier réels restent à intégrer.
- Le chargement dynamique et la gestion évoluée des compétences restent à construire.
- L'orchestration complète des compétences et des outils reste à développer.

## 12. Évolutions prévues

Les évolutions devront permettre :

- D'ajouter de nouvelles compétences sans modifier le CORE.
- D'ajouter des outils indépendamment des compétences.
- De gérer les versions et dépendances.
- De contrôler les modifications des manifestes.
- De tracer les utilisations et résultats.
- De connecter les outils au système d'approbation serveur.
- De tester chaque compétence et chaque outil indépendamment.

## 13. Références

- ARCH-0002 : Structure du dépôt.
- ARCH-0003 : Contrat API / CORE.
- ARCH-0004 : Contrat identité et permissions.
- `packages/skills/src/manifest.ts`
- `packages/skills/src/catalog.ts`
- `packages/skills/src/registry.ts`
- `packages/tools/src/manifest.ts`
- `packages/tools/src/registry.ts`
- `packages/core/src/skills.ts`
- `packages/core/src/tool-access.ts`
- `packages/core/src/index.ts`
