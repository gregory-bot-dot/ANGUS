ARCH-0006 — Contrat MISSIONS

1. Objectif

Le système MISSIONS permet à ANGUS de transformer une demande utilisateur en un objectif structuré, composé d’étapes cohérentes et suivies dans le temps.

Une mission représente un travail à accomplir, et non une simple réponse conversationnelle.

MISSIONS doit permettre à ANGUS de :

* comprendre l’objectif demandé ;
* identifier les compétences nécessaires ;
* sélectionner les SKILLS et TOOLS disponibles ;
* décomposer le travail en étapes ordonnées ;
* identifier les dépendances entre les étapes ;
* estimer les permissions nécessaires ;
* préparer les actions ;
* demander les validations requises ;
* suivre l’avancement ;
* restituer un résultat vérifiable.

2. Principes fondamentaux

MISSIONS respecte les principes suivants :

1. Une mission appartient toujours à un utilisateur authentifié.
2. Une mission possède un objectif clairement défini.
3. Une mission est composée d’étapes identifiables.
4. Chaque étape possède un statut et un résultat éventuel.
5. Une étape ne peut utiliser que des SKILLS et TOOLS connus et autorisés.
6. Les permissions sont vérifiées côté serveur.
7. Une mission ne peut jamais augmenter elle-même les permissions de son utilisateur.
8. Une action nécessitant une confirmation doit être approuvée explicitement.
9. Une approbation ne vaut que pour l’action et les données qui ont été présentées.
10. L’exécution doit être traçable et contrôlable.

3. Modèle de mission

Une mission doit comporter au minimum :

* id : identifiant unique ;
* userId : propriétaire de la mission ;
* title : titre lisible ;
* objective : objectif détaillé ;
* status : état actuel ;
* steps : liste des étapes ;
* createdAt : date de création ;
* updatedAt : date de dernière modification ;
* completedAt : date de fin éventuelle ;
* result : résultat global éventuel ;
* error : erreur globale éventuelle.

Les données d’une mission ne doivent jamais être accessibles à un autre utilisateur sans autorisation explicite.

4. Modèle d’étape

Chaque étape doit comporter au minimum :

* id : identifiant unique dans la mission ;
* missionId : mission associée ;
* title : titre de l’étape ;
* description : travail attendu ;
* status : état de l’étape ;
* skillIds : compétences mobilisées ;
* toolIds : outils nécessaires ;
* requiredPermissions : permissions nécessaires ;
* dependsOn : identifiants des étapes préalables ;
* result : résultat éventuel ;
* error : erreur éventuelle.

Une étape dépendante ne peut pas commencer tant que ses prérequis ne sont pas satisfaits.

5. Cycle de vie

Mission

Les statuts prévus sont :

* draft : mission en préparation ;
* planned : plan préparé ;
* awaiting_approval : validation utilisateur nécessaire ;
* running : mission en cours ;
* paused : mission suspendue ;
* completed : mission terminée ;
* failed : mission en échec ;
* cancelled : mission annulée.

Étape

Les statuts prévus sont :

* pending : en attente ;
* ready : prête à être exécutée ;
* awaiting_approval : validation nécessaire ;
* running : en cours ;
* completed : terminée ;
* failed : en échec ;
* skipped : ignorée ;
* cancelled : annulée.

Les transitions doivent être contrôlées. Un changement de statut ne doit jamais permettre de contourner une vérification de sécurité.

6. Planification

Le moteur de planification doit :

1. analyser l’objectif ;
2. identifier les informations manquantes ;
3. sélectionner les SKILLS pertinentes ;
4. identifier les TOOLS nécessaires ;
5. construire les étapes ;
6. définir leurs dépendances ;
7. calculer les permissions nécessaires ;
8. détecter les actions nécessitant une approbation ;
9. présenter un plan compréhensible à l’utilisateur.

La planification ne constitue pas une autorisation d’exécution.

Si une demande est ambiguë ou insuffisamment documentée, ANGUS doit demander les précisions indispensables avant de poursuivre.

7. Sécurité et approbations

MISSIONS applique le principe du moindre privilège.

Les permissions reconnues sont :

* read : consultation ;
* prepare : préparation sans effet externe non autorisé ;
* modify : modification ;
* sensitive : action sensible.

Règles obligatoires :

* Les permissions de l’utilisateur sont vérifiées côté serveur.
* Les permissions nécessaires sont vérifiées pour chaque étape.
* Une mission ne peut pas transmettre ses permissions à une autre mission.
* Une étape ne peut pas appeler un outil non déclaré ou non autorisé.
* Les actions modify et sensitive nécessitent une validation explicite selon le système d’approbation.
* Une approbation doit être liée à l’utilisateur, à l’action et à son contenu exact.
* Une approbation expirée, déjà consommée ou devenue invalide ne peut pas être réutilisée.
* Toute modification du contenu approuvé impose une nouvelle validation.
* Une erreur de permission bloque l’étape concernée.

La création d’un plan ne doit jamais déclencher implicitement une action externe.

8. Exécution

MISSIONS doit séparer clairement :

* la planification ;
* la préparation ;
* la validation ;
* l’exécution ;
* la vérification du résultat.

L’exécution doit passer par les mécanismes serveur autorisés.

Le moteur ne doit pas exécuter directement du code arbitraire produit par un modèle IA.

Chaque action doit être associée à un outil identifié et à un contrôle de permissions.

Les opérations susceptibles d’être répétées doivent prévoir une protection contre les doubles exécutions lorsque cela est possible.

9. Gestion des erreurs

Une erreur sur une étape doit être enregistrée et rattachée à cette étape.

Le moteur doit pouvoir :

* arrêter une étape ;
* suspendre une mission ;
* identifier les étapes bloquées ;
* conserver les résultats déjà obtenus ;
* permettre une reprise contrôlée ;
* signaler clairement les erreurs à l’utilisateur.

Une reprise ne doit jamais contourner une approbation ou répéter aveuglément une action ayant potentiellement déjà produit un effet externe.

10. Traçabilité

Les événements importants doivent être traçables :

* création de mission ;
* modification du plan ;
* démarrage et arrêt ;
* changement de statut ;
* demande d’approbation ;
* approbation ou refus ;
* exécution d’une étape ;
* résultat obtenu ;
* erreur rencontrée ;
* annulation.

Les événements doivent être associés à l’utilisateur et à la mission concernée.

Les informations sensibles ne doivent pas être exposées dans les journaux.

11. Architecture et responsabilités

MISSIONS s’appuie sur les composants existants :

* CORE : compréhension et coordination ;
* SKILLS : compétences mobilisables ;
* TOOLS : capacités déclarées ;
* SECURITY : permissions et contrôles ;
* système d’approbation : validation des actions ;
* API : accès authentifié et orchestration côté serveur.

MISSIONS ne doit pas dupliquer les responsabilités de ces composants.

Les AGENTS pourront ultérieurement participer à certaines étapes, selon leur propre contrat d’architecture.

12. Périmètre de la première version

La première version doit se concentrer sur :

1. la création d’une mission ;
2. la génération d’un plan structuré ;
3. la création d’étapes ordonnées ;
4. la gestion des dépendances ;
5. la vérification des permissions ;
6. le suivi des statuts ;
7. la présentation du plan à l’utilisateur ;
8. la préparation des validations nécessaires.

L’exécution réelle des actions dépendra de la disponibilité des outils serveur correspondants.

Une mission ne doit pas être présentée comme exécutée si ses actions n’ont pas réellement été réalisées et vérifiées.

13. Hors périmètre initial

Les fonctionnalités suivantes seront traitées ultérieurement :

* orchestration avancée de plusieurs AGENTS ;
* exécution parallèle complexe ;
* planification automatique récurrente ;
* automatisations autonomes ;
* intégrations externes multiples ;
* optimisation automatique des plans ;
* reprise intelligente avancée.

14. Critères de validation

Le contrat MISSIONS sera considéré comme correctement implémenté lorsque les tests démontreront que :

* une mission est toujours liée à son propriétaire ;
* un plan peut être créé à partir d’un objectif ;
* les étapes et dépendances sont cohérentes ;
* les transitions de statuts invalides sont refusées ;
* les permissions sont contrôlées côté serveur ;
* une action non approuvée ne peut pas être exécutée ;
* une approbation ne peut pas être réutilisée ;
* les erreurs sont traçables ;
* une mission terminée possède un résultat vérifiable ;
* les données d’un utilisateur ne sont pas accessibles à un autre utilisateur.

⸻

Statut : contrat d’architecture à valider.

Ce document définit la cible fonctionnelle de MISSIONS. Il ne signifie pas que ces fonctionnalités sont déjà implémentées.