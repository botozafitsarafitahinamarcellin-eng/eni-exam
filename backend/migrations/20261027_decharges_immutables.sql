BEGIN;

ALTER TABLE decharges
  DROP CONSTRAINT IF EXISTS decharges_examen_id_fkey,
  ADD CONSTRAINT decharges_examen_id_fkey
    FOREIGN KEY (examen_id) REFERENCES examens(id) ON DELETE RESTRICT;

ALTER TABLE decharge_corrections
  DROP CONSTRAINT IF EXISTS decharge_corrections_decharge_id_fkey,
  DROP CONSTRAINT IF EXISTS decharge_corrections_examen_id_fkey,
  ADD CONSTRAINT decharge_corrections_decharge_id_fkey
    FOREIGN KEY (decharge_id) REFERENCES decharges(id) ON DELETE RESTRICT,
  ADD CONSTRAINT decharge_corrections_examen_id_fkey
    FOREIGN KEY (examen_id) REFERENCES examens(id) ON DELETE RESTRICT;

ALTER TABLE decharge_retours
  DROP CONSTRAINT IF EXISTS decharge_retours_examen_id_fkey,
  ADD CONSTRAINT decharge_retours_examen_id_fkey
    FOREIGN KEY (examen_id) REFERENCES examens(id) ON DELETE RESTRICT;

CREATE OR REPLACE FUNCTION refuser_suppression_decharge()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Les décharges sont conservées et ne peuvent pas être supprimées.'
    USING ERRCODE = '23503', CONSTRAINT = 'decharges_immutables';
END;
$$;

DROP TRIGGER IF EXISTS decharges_immutables ON decharges;
CREATE TRIGGER decharges_immutables
  BEFORE DELETE ON decharges
  FOR EACH ROW EXECUTE FUNCTION refuser_suppression_decharge();

DROP TRIGGER IF EXISTS decharge_corrections_immutables ON decharge_corrections;
CREATE TRIGGER decharge_corrections_immutables
  BEFORE DELETE ON decharge_corrections
  FOR EACH ROW EXECUTE FUNCTION refuser_suppression_decharge();

DROP TRIGGER IF EXISTS decharge_retours_immutables ON decharge_retours;
CREATE TRIGGER decharge_retours_immutables
  BEFORE DELETE ON decharge_retours
  FOR EACH ROW EXECUTE FUNCTION refuser_suppression_decharge();

COMMIT;
