BEGIN;

ALTER TABLE decharges
  ADD COLUMN IF NOT EXISTS unite TEXT NOT NULL DEFAULT 'copies'
  CHECK (unite IN ('copies', 'enveloppes'));

ALTER TABLE decharge_corrections
  ADD COLUMN IF NOT EXISTS unite TEXT NOT NULL DEFAULT 'copies'
  CHECK (unite IN ('copies', 'enveloppes'));

ALTER TABLE decharge_retours
  ADD COLUMN IF NOT EXISTS unite TEXT NOT NULL DEFAULT 'copies'
  CHECK (unite IN ('copies', 'enveloppes'));

ALTER TABLE salle_surveillants
  ADD COLUMN IF NOT EXISTS responsable_decharge BOOLEAN NOT NULL DEFAULT FALSE;

WITH responsable AS (
  SELECT salle_id, surveillant_id,
         ROW_NUMBER() OVER (PARTITION BY salle_id ORDER BY surveillant_id) AS rang
  FROM salle_surveillants
)
UPDATE salle_surveillants ss
SET responsable_decharge = (r.rang = 1)
FROM responsable r
WHERE r.salle_id = ss.salle_id
  AND r.surveillant_id = ss.surveillant_id
  AND NOT EXISTS (
    SELECT 1
    FROM salle_surveillants existant
    WHERE existant.salle_id = ss.salle_id
      AND existant.responsable_decharge
  );

CREATE UNIQUE INDEX IF NOT EXISTS salle_surveillants_un_responsable_decharge
  ON salle_surveillants (salle_id)
  WHERE responsable_decharge;

COMMIT;
