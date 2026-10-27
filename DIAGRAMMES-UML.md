# Diagrammes UML — ENI Exam

Ces diagrammes représentent la conception déduite du code présent dans le dépôt
(interface React, API Express et base PostgreSQL). Ils utilisent Mermaid et
peuvent être prévisualisés dans VS Code ou GitHub.

## 1. Diagramme de cas d’utilisation

Les principales fonctions visibles dans l’application sont réparties entre
l’administrateur et l’agent de scolarité. Certaines opérations sont partagées ;
les autorisations effectives restent celles définies par les routes de l’API.

```mermaid
flowchart LR
    Admin{{Administrateur}}
    Scolarite{{Agent de scolarité}}

    subgraph ENI["Application ENI Exam"]
        Auth([S'authentifier et gérer son profil])
        Annee([Gérer les années et les sessions])
        Referentiels([Gérer étudiants, matières, salles et personnel])
        Planning([Planifier les examens])
        Affectation([Affecter les classes, salles et surveillants])
        Placement([Répartir les étudiants dans les salles])
        Enrolement([Enrôler les étudiants à la reconnaissance faciale])
        Presence([Suivre les présences en direct])
        Correction([Corriger manuellement une présence])
        Decharge([Signer et suivre les décharges])
        Notes([Saisir et suivre les notes et les étapes de correction])
        Stats([Consulter les statistiques])
    end

    Admin --> Auth
    Scolarite --> Auth
    Admin --> Annee
    Admin --> Referentiels
    Admin --> Planning
    Admin --> Affectation
    Admin --> Placement
    Admin --> Enrolement
    Admin --> Presence
    Scolarite --> Presence
    Admin --> Correction
    Admin --> Decharge
    Scolarite --> Decharge
    Admin --> Notes
    Admin --> Stats
    Scolarite --> Stats
```

## 2. Diagramme d’architecture

La détection et la comparaison des visages sont effectuées côté navigateur. Le
serveur reçoit l’identifiant de l’étudiant reconnu et enregistre la présence.

```mermaid
flowchart LR
    Utilisateur["Administrateur / agent de scolarité"]
    Navigateur["Navigateur<br/>React, React Router"]
    Contextes["Contextes<br/>authentification, année, thème"]
    Camera["Caméra et modèles face-api.js<br/>traitement local"]
    ClientAPI["Client HTTP<br/>frontend/src/services/api.js"]
    API["API REST<br/>Express"]
    Auth["Middleware JWT<br/>vérification du rôle"]
    Controllers["Contrôleurs"]
    Models["Modèles d’accès aux données"]
    PostgreSQL[("PostgreSQL")]

    Utilisateur --> Navigateur
    Navigateur --> Contextes
    Navigateur --> Camera
    Navigateur --> ClientAPI
    Camera -->|"empreintes chargées et présence reconnue"| ClientAPI
    ClientAPI -->|"requêtes /api/*"| API
    API --> Auth
    Auth --> Controllers
    Controllers --> Models
    Models --> PostgreSQL
    PostgreSQL --> Models
    Models --> Controllers
    Controllers --> API
    API -->|"JSON / flux SSE"| ClientAPI
```

## 3. Diagramme de classes métier

Les associations décrivent les principales relations utilisées par l’application.
Les tables de liaison sont représentées explicitement. Les attributs sont
volontairement limités aux informations structurantes.

```mermaid
classDiagram
    class Utilisateur {
        +id
        +identifiant
        +nom
        +role
        +mot_de_passe_hash
        +photo_profil
    }
    class AnneeUniversitaire {
        +id
        +libelle
    }
    class Session {
        +id
        +semestre
        +type
    }
    class Classe {
        +id
        +niveau
        +parcours
        +groupe
    }
    class Etudiant {
        +id
        +matricule
        +nom
        +enrole
        +photo_faciale
    }
    class EmpreinteFaciale {
        +id
        +descripteur
        +consentement
    }
    class Matiere {
        +id
        +intitule
        +mode_evaluation
        +semestre
    }
    class MatiereClasse {
        +matiere_id
        +classe_id
    }
    class Enseignant {
        +id
        +titre
        +nom
        +contact
    }
    class EnseignantMatiere {
        +enseignant_id
        +matiere_id
    }
    class Salle {
        +id
        +nom
        +capacite
        +colonnes
        +porte
    }
    class Surveillant {
        +id
        +titre
        +nom
        +contact
    }
    class SalleSurveillant {
        +salle_id
        +surveillant_id
        +responsable_decharge
    }
    class Affectation {
        +id
        +salle_id
        +classe_id
    }
    class AffectationSurveillant {
        +affectation_id
        +surveillant_id
    }
    class Examen {
        +id
        +date_examen
        +heure_debut
        +heure_fin
        +correction
        +depouillement
        +transcription
        +affichage
    }
    class Presence {
        +id
        +type_epreuve
        +present
        +methode
        +heure_arrivee
    }
    class Note {
        +id
        +type_epreuve
        +valeur
    }
    class Decharge {
        +id
        +ordre
        +etape
        +copies_attendues
        +copies_comptees
        +signature
        +signe_le
        +unite
    }
    class DechargeCorrection {
        +id
        +version
        +signature
        +signe_le
    }
    class DechargeRetour {
        +id
        +ordre_retourne
        +ordre_declencheur
        +demande_le
        +resolue_le
    }
    class Place {
        +salle_id
        +classe_id
        +etudiant_id
        +numero
        +rang
    }

    AnneeUniversitaire "1" --> "0..*" Session : regroupe
    AnneeUniversitaire "1" --> "0..*" Classe : définit
    AnneeUniversitaire "1" --> "0..*" Etudiant : concerne
    AnneeUniversitaire "1" --> "0..*" Matiere : concerne
    AnneeUniversitaire "1" --> "0..*" Salle : contient
    AnneeUniversitaire "1" --> "0..*" Surveillant : concerne

    Classe "1" --> "0..*" Etudiant : accueille
    Etudiant "1" --> "0..*" EmpreinteFaciale : possède

    Matiere "1" --> "0..*" MatiereClasse
    Classe "1" --> "0..*" MatiereClasse
    Enseignant "1" --> "0..*" EnseignantMatiere
    Matiere "1" --> "0..1" EnseignantMatiere

    Salle "1" --> "0..*" SalleSurveillant
    Surveillant "1" --> "0..*" SalleSurveillant
    Salle "1" --> "0..*" Affectation
    Classe "1" --> "0..1" Affectation
    Affectation "1" --> "0..*" AffectationSurveillant
    Surveillant "1" --> "0..*" AffectationSurveillant

    Session "1" --> "0..*" Examen
    Matiere "1" --> "0..*" Examen
    Classe "1" --> "0..*" Examen
    Salle "1" --> "0..*" Examen
    Enseignant "1" --> "0..*" Examen : enseigne

    Examen "1" --> "0..*" Presence
    Etudiant "1" --> "0..*" Presence
    Examen "1" --> "0..*" Note
    Etudiant "1" --> "0..*" Note

    Examen "1" --> "0..*" Decharge
    Decharge "1" --> "0..*" DechargeCorrection : versions
    Examen "1" --> "0..*" DechargeRetour : retours
    Surveillant "0..1" --> "0..*" Decharge : signe
    Enseignant "0..1" --> "0..*" Decharge : signe

    Salle "1" --> "0..*" Place
    Classe "1" --> "0..*" Place
    Etudiant "1" --> "0..1" Place : est placé
```

> La migration impose au plus un enseignant associé à une matière. La relation
> `Classe`–`Affectation` est représentée comme une affectation active au plus
> par classe, conformément au fonctionnement des écrans d’affectation.
>
> Les tables `DechargeCorrection` conservent les versions signées. Une demande
> de retour est rattachée à l’examen et repère les décharges par leur ordre.

## 4. Diagramme de séquence — présence par reconnaissance faciale

```mermaid
sequenceDiagram
    actor Agent as Administrateur / agent de scolarité
    participant UI as Vue directe (React)
    participant Cam as Caméra et face-api.js
    participant API as API Express
    participant JWT as Middleware JWT
    participant Ctrl as PresenceController
    participant Exam as Modèle Examen
    participant Presence as Modèle Presence
    participant DB as PostgreSQL

    Agent->>UI: Ouvre la vue directe et choisit un examen
    UI->>API: GET /api/etudiants/empreintes?examen_id=...
    API->>JWT: Vérifier le jeton
    JWT-->>API: Utilisateur authentifié
    API->>DB: Lire les empreintes des étudiants admissibles
    DB-->>UI: Descripteurs faciaux et identités
    Note over UI,Cam: La vidéo et la comparaison restent dans le navigateur

    Cam-->>UI: Étudiant reconnu localement
    UI->>API: POST /api/presences/reconnaissance<br/>{examen_id, etudiant_id}
    API->>JWT: Vérifier le jeton
    JWT-->>API: Utilisateur authentifié
    API->>Ctrl: Transmettre la demande
    Ctrl->>Exam: trouver(examen_id)
    Exam->>DB: Charger l'examen
    DB-->>Exam: Examen, horaire et classe
    Exam-->>Ctrl: Détails de l'examen
    Ctrl->>Ctrl: Vérifier la période de pointage
    Ctrl->>Presence: etudiantAdmis(etudiant_id, examen)
    Presence->>DB: Vérifier l'étudiant et son admissibilité
    DB-->>Presence: Résultat de la vérification
    Presence-->>Ctrl: Étudiant admissible
    Ctrl->>Presence: marquerFaciale(examen_id, etudiant_id)
    Presence->>DB: Insérer ou mettre à jour la présence
    DB-->>Presence: Présence enregistrée ou déjà présente
    Presence-->>Ctrl: Résultat
    Ctrl-->>UI: 201 présence enregistrée / déjà présent
    UI-->>Agent: Actualiser la liste et les compteurs
```

## 5. Diagramme de séquence — signature d’une décharge

```mermaid
sequenceDiagram
    actor Agent as Administrateur / agent de scolarité
    participant UI as Page Décharges (React)
    participant API as API Express
    participant JWT as Middleware JWT et rôle
    participant Ctrl as DechargeController
    participant Model as Modèle Decharge
    participant DB as PostgreSQL

    Agent->>UI: Consulte les étapes d'un examen
    UI->>API: GET /api/decharges/examen/:id
    API->>JWT: Vérifier le jeton
    JWT-->>API: Utilisateur authentifié
    API->>Ctrl: Charger le détail
    Ctrl->>Model: Lire étapes, signatures et retours
    Model->>DB: SELECT examen, décharges et versions
    DB-->>UI: État des décharges

    Agent->>UI: Saisit le comptage et signe
    UI->>API: POST /api/decharges/examen/:id/signer
    API->>JWT: Vérifier le jeton et le rôle autorisé
    JWT-->>API: Rôle autorisé
    API->>Ctrl: Valider et traiter la signature
    Ctrl->>Model: ajouter(décharge)
    Model->>DB: Insérer la signature et le comptage
    DB-->>Model: Décharge créée
    Model-->>Ctrl: Confirmation
    Ctrl-->>UI: Décharge mise à jour
    UI-->>Agent: Afficher la prochaine étape

    opt Écart nécessitant une correction
        Agent->>UI: Corrige une signature ou traite un retour
        UI->>API: PUT /api/decharges/.../signer ou POST /api/decharges/.../retour
        API->>JWT: Vérifier le jeton et le rôle autorisé
        API->>Ctrl: Traiter la correction / le retour
        Ctrl->>Model: Transaction de correction
        Model->>DB: Ajouter une version sans écraser l'originale
        Model->>DB: Résoudre le retour si nécessaire
        DB-->>UI: Historique actualisé
    end
```
