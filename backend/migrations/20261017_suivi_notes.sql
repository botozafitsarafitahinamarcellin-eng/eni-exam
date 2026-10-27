BEGIN;

ALTER TABLE examens
  ADD COLUMN IF NOT EXISTS correction BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS depouillement BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS transcription BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS affichage BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS notes (
  id SERIAL PRIMARY KEY,
  examen_id INTEGER NOT NULL REFERENCES examens(id) ON DELETE CASCADE,
  etudiant_id INTEGER NOT NULL REFERENCES etudiants(id) ON DELETE CASCADE,
  type_epreuve TEXT NOT NULL DEFAULT 'normale'
    CHECK (type_epreuve IN ('normale', 'rattrapage', 'projet')),
  valeur NUMERIC(4, 2) NOT NULL CHECK (valeur >= 0 AND valeur <= 20),
  UNIQUE (examen_id, etudiant_id, type_epreuve)
);

COMMIT;
