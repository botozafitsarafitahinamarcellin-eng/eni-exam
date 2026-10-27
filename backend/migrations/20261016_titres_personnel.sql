BEGIN;

ALTER TABLE enseignants
  ADD COLUMN IF NOT EXISTS titre TEXT NOT NULL DEFAULT 'Pr';

ALTER TABLE surveillants
  ADD COLUMN IF NOT EXISTS titre TEXT NOT NULL DEFAULT 'Mr';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'enseignants_titre_check'
      AND conrelid = 'enseignants'::regclass
  ) THEN
    ALTER TABLE enseignants
      ADD CONSTRAINT enseignants_titre_check CHECK (titre IN ('Pr', 'Dr'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'surveillants_titre_check'
      AND conrelid = 'surveillants'::regclass
  ) THEN
    ALTER TABLE surveillants
      ADD CONSTRAINT surveillants_titre_check CHECK (titre IN ('Mr', 'Mme'));
  END IF;
END
$$;

COMMIT;
