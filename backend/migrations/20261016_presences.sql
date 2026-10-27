BEGIN;

CREATE TABLE IF NOT EXISTS presences (
  id SERIAL PRIMARY KEY,
  examen_id INTEGER NOT NULL REFERENCES examens(id) ON DELETE CASCADE,
  etudiant_id INTEGER NOT NULL REFERENCES etudiants(id) ON DELETE CASCADE,
  type_epreuve TEXT NOT NULL DEFAULT 'normale'
    CHECK (type_epreuve IN ('normale', 'rattrapage', 'projet')),
  present BOOLEAN NOT NULL DEFAULT FALSE,
  methode TEXT NOT NULL CHECK (methode IN ('faciale', 'manuelle')),
  heure_arrivee TIMESTAMPTZ,
  UNIQUE (examen_id, etudiant_id, type_epreuve)
);

COMMIT;
