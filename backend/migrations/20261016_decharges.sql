BEGIN;

CREATE TABLE IF NOT EXISTS decharges (
  id SERIAL PRIMARY KEY,
  examen_id INTEGER NOT NULL REFERENCES examens(id) ON DELETE CASCADE,
  ordre INTEGER NOT NULL CHECK (ordre > 0),
  etape TEXT NOT NULL CHECK (etape IN ('depot', 'remise', 'retour')),
  surveillant_id INTEGER REFERENCES surveillants(id) ON DELETE SET NULL,
  enseignant_id INTEGER REFERENCES enseignants(id) ON DELETE SET NULL,
  copies_attendues INTEGER NOT NULL CHECK (copies_attendues >= 0),
  copies_comptees INTEGER NOT NULL CHECK (copies_comptees >= 0),
  signature TEXT NOT NULL,
  signe_le TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (examen_id, ordre)
);

COMMIT;
