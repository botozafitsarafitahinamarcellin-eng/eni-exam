BEGIN;

ALTER TABLE enseignants
  DROP CONSTRAINT IF EXISTS enseignants_titre_check;

ALTER TABLE enseignants
  ADD CONSTRAINT enseignants_titre_check CHECK (titre IN ('Pr', 'Dr', 'Mr', 'Mme'));

COMMIT;
