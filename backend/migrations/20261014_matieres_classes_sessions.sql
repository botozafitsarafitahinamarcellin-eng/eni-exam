BEGIN;

ALTER TABLE matieres
  ADD COLUMN IF NOT EXISTS semestre SMALLINT;

CREATE TABLE IF NOT EXISTS matiere_classes (
  matiere_id INTEGER NOT NULL REFERENCES matieres(id) ON DELETE CASCADE,
  classe_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  PRIMARY KEY (matiere_id, classe_id)
);

INSERT INTO matiere_classes (matiere_id, classe_id)
SELECT m.id, c.id
FROM matieres m
JOIN classes c
  ON c.annee_id = m.annee_id
 AND c.niveau = m.niveau
 AND c.parcours = m.parcours
 AND c.groupe = m.groupe
ON CONFLICT DO NOTHING;

INSERT INTO matiere_classes (matiere_id, classe_id)
SELECT x.matiere_id, x.classe_id
FROM examens x
JOIN matieres m ON m.id = x.matiere_id
JOIN classes c ON c.id = x.classe_id AND c.annee_id = m.annee_id
ON CONFLICT DO NOTHING;

WITH semestres_uniques AS (
  SELECT x.matiere_id,
         MIN(NULLIF(regexp_replace(s.semestre, '[^0-9]', '', 'g'), '')::smallint) AS semestre
  FROM examens x
  JOIN sessions s ON s.id = x.session_id
  GROUP BY x.matiere_id
  HAVING COUNT(DISTINCT NULLIF(regexp_replace(s.semestre, '[^0-9]', '', 'g'), '')::smallint) = 1
)
UPDATE matieres m
SET semestre = su.semestre
FROM semestres_uniques su
WHERE su.matiere_id = m.id
  AND m.semestre IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM enseignant_matieres
    GROUP BY matiere_id
    HAVING COUNT(DISTINCT enseignant_id) > 1
  ) THEN
    RAISE EXCEPTION
      'Some subjects have multiple teachers. Resolve those assignments before applying the unique-teacher constraint.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS enseignant_matieres_matiere_unique
  ON enseignant_matieres (matiere_id);

COMMIT;
