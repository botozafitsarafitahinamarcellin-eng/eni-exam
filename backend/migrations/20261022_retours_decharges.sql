BEGIN;

CREATE TABLE IF NOT EXISTS decharge_corrections (
  id SERIAL PRIMARY KEY,
  decharge_id INTEGER NOT NULL REFERENCES decharges(id) ON DELETE CASCADE,
  examen_id INTEGER NOT NULL REFERENCES examens(id) ON DELETE CASCADE,
  ordre INTEGER NOT NULL CHECK (ordre > 0),
  version INTEGER NOT NULL CHECK (version > 1),
  etape TEXT NOT NULL CHECK (etape IN ('depot', 'remise', 'retour')),
  surveillant_id INTEGER REFERENCES surveillants(id) ON DELETE SET NULL,
  enseignant_id INTEGER REFERENCES enseignants(id) ON DELETE SET NULL,
  copies_attendues INTEGER NOT NULL CHECK (copies_attendues >= 0),
  copies_comptees INTEGER NOT NULL CHECK (copies_comptees >= 0),
  signature TEXT NOT NULL,
  signe_le TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (examen_id, ordre, version)
);

CREATE TABLE IF NOT EXISTS decharge_retours (
  id SERIAL PRIMARY KEY,
  examen_id INTEGER NOT NULL REFERENCES examens(id) ON DELETE CASCADE,
  ordre_retourne INTEGER NOT NULL CHECK (ordre_retourne > 0),
  ordre_declencheur INTEGER NOT NULL CHECK (ordre_declencheur > 0),
  copies_attendues INTEGER NOT NULL CHECK (copies_attendues >= 0),
  copies_comptees INTEGER NOT NULL CHECK (copies_comptees >= 0),
  demande_le TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolue_le TIMESTAMPTZ,
  CHECK (ordre_declencheur IN (ordre_retourne, ordre_retourne + 1))
);

CREATE UNIQUE INDEX IF NOT EXISTS decharge_retours_un_seul_actif
  ON decharge_retours (examen_id)
  WHERE resolue_le IS NULL;

WITH ecarts AS (
  SELECT d.examen_id, d.ordre, d.copies_attendues, d.copies_comptees,
         ROW_NUMBER() OVER (PARTITION BY d.examen_id ORDER BY d.ordre) AS rang
  FROM decharges d
  WHERE d.copies_comptees <> d.copies_attendues
)
INSERT INTO decharge_retours
  (examen_id, ordre_retourne, ordre_declencheur, copies_attendues, copies_comptees)
SELECT examen_id, ordre, ordre, copies_attendues, copies_comptees
FROM ecarts
WHERE rang = 1
ON CONFLICT DO NOTHING;

COMMIT;
