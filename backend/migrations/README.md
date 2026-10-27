# Database migrations

Back up the database, then run `20261014_matieres_classes_sessions.sql` against it before starting the updated backend.

The migration links existing subjects to matching classes and infers a subject's semester when all of its scheduled exams belong to the same semester. Existing subjects with no inferable semester remain unset until edited.

If the migration reports subjects assigned to multiple teachers, resolve those assignments in the data first and rerun it. It does not delete or choose between existing teacher assignments.

Run `20261014_edt_periode.sql` to store each EDT's start date and duration. Existing EDTs are initialized from their scheduled exams, or from the start of their academic year when they are empty.

Run `20261015_photo_faciale_etudiants.sql` to add the optional enrolled-student face thumbnail. Existing facial enrollments do not contain a saved photo; re-enroll those students with their consent to create one.

Run `20261015_position_porte_salles.sql` to save room doors anywhere along the room perimeter. Existing saved positions are moved to their nearest wall.

Run `20261016_presences.sql` to create the exam attendance register used by facial recognition.

Run `20261016_decharges.sql` to create the sequential copy-transfer signatures table used by Scolarité.

Run `20261022_retours_decharges.sql` to allow copy-count corrections to return to a prior signatory while preserving every earlier signature.

Run `20261022_decharges_enveloppes_surveillants.sql` to count sealed envelopes in the discharge circuit and designate one room supervisor as its signatory. Existing copy-based discharge records remain archived as copies.

Run `20261022_matieres_l1_pro_issi.sql` to link each L1 subject to every L1 class in the same academic year. New and edited L1 subjects are linked to all L1 classes automatically.

Run `20261016_titres_personnel.sql` to add academic titles for teachers and honorifics for invigilators.

Run `20261022_titres_enseignants_monsieur_madame.sql` to allow Monsieur and Madame as teacher titles.

Run `20261017_photo_profil.sql` to add optional profile photos for users.

Run `20261017_suivi_notes.sql` to add grade-processing steps to exams and create the grade table used by the Scolarité tracking and grade-entry pages.
