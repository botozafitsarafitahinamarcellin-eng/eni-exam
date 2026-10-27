BEGIN;

ALTER TABLE salles
  ADD COLUMN IF NOT EXISTS porte_x NUMERIC(5, 2),
  ADD COLUMN IF NOT EXISTS porte_y NUMERIC(5, 2);

ALTER TABLE salles
  DROP CONSTRAINT IF EXISTS salles_porte_x_range,
  DROP CONSTRAINT IF EXISTS salles_porte_y_range,
  DROP CONSTRAINT IF EXISTS salles_porte_on_perimeter;

UPDATE salles
SET porte_x = CASE
      WHEN LEAST(porte_x, 100 - porte_x) <= LEAST(porte_y, 100 - porte_y)
        THEN CASE WHEN porte_x <= 50 THEN 0 ELSE 100 END
      ELSE porte_x
    END,
    porte_y = CASE
      WHEN LEAST(porte_x, 100 - porte_x) > LEAST(porte_y, 100 - porte_y)
        THEN CASE WHEN porte_y <= 50 THEN 0 ELSE 100 END
      ELSE porte_y
    END
WHERE porte_x IS NOT NULL AND porte_y IS NOT NULL
  AND porte_x NOT IN (0, 100) AND porte_y NOT IN (0, 100);

DO $$
BEGIN
  ALTER TABLE salles
    ADD CONSTRAINT salles_porte_x_range CHECK (porte_x IS NULL OR porte_x BETWEEN 0 AND 100),
    ADD CONSTRAINT salles_porte_y_range CHECK (porte_y IS NULL OR porte_y BETWEEN 0 AND 100),
    ADD CONSTRAINT salles_porte_on_perimeter CHECK (
      (porte_x IN (0, 100) AND porte_y BETWEEN 5 AND 95)
      OR (porte_y IN (0, 100) AND porte_x BETWEEN 5 AND 95)
      OR (porte_x IS NULL AND porte_y IS NULL)
    );
END $$;

COMMIT;
