ADR-0001 — Socle d’hébergement Cloudflare

* Statut : accepté
* Date : 10 décembre 2026
* Projet : ANGUS

1. Décision

ANGUS utilisera Cloudflare comme socle d’hébergement et d’exécution.

Cette décision définit l’infrastructure de référence. Elle ne signifie pas que tous les services doivent être créés immédiatement.

2. Architecture retenue

Couche	Technologie	Rôle
Interface	Cloudflare Pages	Héberger l’application web et sa PWA
API et moteur serveur	Cloudflare Workers	Exposer les API et exécuter la logique serveur
Données structurées	Cloudflare D1	Stocker les utilisateurs, réglages, missions et métadonnées
Fichiers	Cloudflare R2	Stocker les fichiers et pièces jointes si nécessaire
Intelligence artificielle	Adaptateurs multi-fournisseurs	Changer de fournisseur IA sans modifier le CORE

3. Principes non négociables

1. Aucun secret ni clé privée dans le navigateur ou dans le dépôt GitHub.
2. Les secrets sont conservés dans les paramètres sécurisés de l’environnement serveur.
3. Toute donnée privée est protégée par une authentification et des contrôles d’autorisation côté serveur.
4. Le navigateur ne décide jamais seul qu’une action est autorisée.
5. Les actions sont séparées en quatre niveaux :
    * Lecture.
    * Préparation.
    * Modification.
    * Action sensible avec confirmation explicite.
6. Les services Cloudflare ne sont créés que lorsqu’une étape du projet en a réellement besoin.
7. Le moteur ANGUS reste indépendant de l’interface et des fournisseurs IA.

4. Points restant à décider

* Fournisseur et mécanisme d’authentification.
* Schéma détaillé de la base D1.
* Fournisseur IA initial et stratégie de routage.
* Besoin réel de R2 et politique de conservation des fichiers.
* Environnements de test et de production.

Ces choix seront définis avant leur implémentation, avec une vérification de sécurité et de coût.

5. Conséquence

La prochaine étape consiste à définir la structure minimale du dépôt et le contrat entre l’interface, l’API et le moteur.

Aucun module métier avancé ne sera développé avant que cette fondation soit claire.