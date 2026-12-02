# Guide des captures backend pour le mémoire

Ce guide retient les fonctionnalités backend les plus utiles à présenter, dans
l'ordre du parcours de l'application. Pour chaque capture, montre le fichier et
la fonction complète avec quelques lignes de contexte. Dans VS Code, utilise
`Ctrl+G` pour aller à la première ligne de la plage indiquée.

## Ordre conseillé des captures

### Étape 1 — Connexion et autorisations

- **Authentification** : `backend/controllers/authController.js`, lignes **6–37** (`login`) — vérification du mot de passe avec bcrypt, contrôle du rôle et création du jeton JWT.
- **Protection des routes** : `backend/middlewares/auth.js`, lignes **3–20** — validation du jeton et restriction des actions selon le rôle.
- **Routes concernées** : `backend/routes/authRoutes.js`, lignes **6–8**.

Ne capture aucun secret, mot de passe, jeton réel ou fichier `.env`.

### Étape 2 — Années universitaires

- **Création d'une année et de ses sessions** : `backend/routes/annees.js`, lignes **55–84** — validation des dates et création atomique de l'année avec ses quatre sessions dans une transaction.
- **Modification et suppression** : `backend/routes/annees.js`, lignes **87–137** — validation des données et gestion des contraintes empêchant une suppression invalide (`PUT` puis `DELETE`).
- **Liste des années et de leurs données associées** : `backend/routes/annees.js`, lignes **29–52**.

Pour une seule capture, privilégie la création transactionnelle de l'année et des sessions.

### Étape 3 — Référentiels

- **Recherche et filtres des étudiants** : `backend/routes/referentiels.js`, lignes **489–527** — filtres par année, classe, groupe et statut d'enrôlement construits avec des paramètres SQL.
- **Validation et création d'un étudiant** : `backend/routes/referentiels.js`, lignes **695–717** — validation des champs, normalisation du parcours et rattachement à une classe de l'année.

Pour une capture concise, privilégie les lignes **695–717**, qui illustrent les contrôles métier et le rattachement à l'année.

### Étape 4 — Enrôlement facial

- **Validation de l'enrôlement** : `backend/controllers/etudiantController.js`, lignes **67–89** — consentement obligatoire, de 3 à 5 descripteurs, 128 valeurs numériques par descripteur et validation de la photo.
- **Enregistrement des empreintes** : `backend/models/Etudiant.js`, lignes **65–88** — persistance des empreintes faciales et mise à jour du statut d'enrôlement.
- **Protection de la route** : `backend/routes/etudiantRoutes.js`, ligne **15** — accès réservé à l'administrateur.

Ne capture pas de vraies données biométriques ni de photos identifiantes.

### Étape 5 — Affectation des étudiants

- **Algorithme de tirage des classes dans les salles** : `backend/models/Repartition.js`, lignes **31–62** — répartition équilibrée selon les places disponibles.
- **Placement des étudiants dans une salle** : `backend/models/Repartition.js`, lignes **64–111**.
- **Exécution et validation de la répartition** : `backend/controllers/repartitionController.js`, lignes **24–32**, et `backend/routes/repartition.js`, ligne **8**.

Pour une seule capture, privilégie `tirage` et ajoute `placerSalle` pour montrer comment le résultat est enregistré.

### Étape 6 — Planning des examens

- **Création d'un planning (EDT)** : `backend/routes/planning.js`, lignes **210–254** — validation de l'année, de la session et de la période, puis création de l'EDT en base. Cette plage montre l'essentiel de la création sans inclure toute la gestion des examens.
- **Détection des conflits d'horaires** : `backend/routes/planning.js`, lignes **112–137** — vérification des conflits d'enseignant, de classe et de surveillant. Cet extrait, plus court, est adapté à une capture.
- **Ajout groupé d'examens** : `backend/routes/planning.js`, lignes **361–432** — contrôle des conflits entre classes puis insertion de toutes les lignes dans une transaction.

Pour montrer la création du planning, capture les lignes **210–254**. Pour expliquer ensuite l'ajout des examens, capture les lignes **361–432**.

### Étape 7 — Vue directe et pointage des présences

- **Enregistrement d'une présence reconnue** : `backend/controllers/presenceController.js`, lignes **109–127** — vérification de la période de pointage, de l'admissibilité de l'étudiant et prévention des doublons.
- **Données des empreintes accessibles pour un examen** : `backend/controllers/etudiantController.js`, lignes **92–99**, et `backend/models/Etudiant.js`, lignes **102–123**.
- **Mise à jour des présences en direct** : `backend/controllers/presenceController.js`, lignes **53–99** — diffusion des changements par Server-Sent Events.
- **Contrôle d'accès aux routes** : `backend/routes/presenceRoutes.js`, lignes **6–13**.

Pour illustrer le traitement principal, capture `reconnaissance` avec la vérification d'admissibilité et l'appel qui marque la présence.

### Étape 8 — Scolarité

- **Validation de la signature manuscrite d'une décharge** : `backend/controllers/dechargeController.js`, lignes **246–265** — vérification de la signature et enregistrement de la décharge.
- **Enregistrement et retour des décharges** : `backend/controllers/dechargeController.js`, lignes **319–322** (`signer`) et **522–564** (`retourner`).
- **Conservation des décharges et de leur historique** : `backend/migrations/20261027_decharges_immutables.sql`, lignes **21–46** — fonction et déclencheurs qui interdisent leur suppression.
- **Routes protégées** : `backend/routes/noteRoutes.js`, lignes **6–10**, et `backend/routes/dechargeRoutes.js`, lignes **6–15**.

Pour les notes, privilégie `feuille`. Pour les décharges, montre la validation de la signature avec la migration qui garantit leur conservation.
