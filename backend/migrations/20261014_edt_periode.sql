BEGIN;

ALTER TABLE edt
  ADD COLUMN IF NOT EXISTS date_debut DATE,
  ADD COLUMN IF NOT EXISTS nb_semaines INTEGER;

UPDATE edt e
SET date_debut = COALESCE(
  (SELECT MIN(x.date_examen) FROM examens x WHERE x.edt_id = e.id),
  (SELECT a.date_debut FROM annees_universitaires a WHERE a.id = e.annee_id),
  CURRENT_DATE
)
WHERE e.date_debut IS NULL;

UPDATE edt e
SET nb_semaines = GREATEST(
  1,
  CEIL((
    COALESCE(
      (SELECT MAX(x.date_examen) FROM examens x WHERE x.edt_id = e.id),
      e.date_debut
    ) - e.date_debut + 1
  )::numeric / 7)::integer
)
WHERE e.nb_semaines IS NULL;

ALTER TABLE edt
  ALTER COLUMN date_debut SET NOT NULL,
  ALTER COLUMN nb_semaines SET DEFAULT 1,
  ALTER COLUMN nb_semaines SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'edt_nb_semaines_positive'
      AND conrelid = 'edt'::regclass
  ) THEN
    ALTER TABLE edt
      ADD CONSTRAINT edt_nb_semaines_positive CHECK (nb_semaines >= 1);
  END IF;
END $$;

COMMIT;