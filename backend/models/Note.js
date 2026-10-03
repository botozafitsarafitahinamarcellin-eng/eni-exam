const pool = require('../config/db');

const Note = {
  async feuille(examenId) {
    const r = await pool.query(
      `SELECT e.id AS etudiant_id, e.matricule, e.nom,
              COALESCE(p.present, FALSE) AS present,
              n1.valeur::float AS note_normale,
              n2.valeur::float AS note_rattrapage,
              n3.valeur::float AS note_projet
       FROM examens x
       JOIN etudiants e ON e.classe_id = x.classe_id
       LEFT JOIN presences p ON p.examen_id = x.id AND p.etudiant_id = e.id AND p.type_epreuve = 'normale'
       LEFT JOIN notes n1 ON n1.examen_id = x.id AND n1.etudiant_id = e.id AND n1.type_epreuve = 'normale'
       LEFT JOIN notes n2 ON n2.examen_id = x.id AND n2.etudiant_id = e.id AND n2.type_epreuve = 'rattrapage'
       LEFT JOIN notes n3 ON n3.examen_id = x.id AND n3.etudiant_id = e.id AND n3.type_epreuve = 'projet'
       WHERE x.id = $1
       ORDER BY e.nom`,
      [examenId]
    );
    return r.rows;
  },

  async etudiantDeClasse(etudiantId, classeId) {
    const r = await pool.query(
      'SELECT id FROM etudiants WHERE id = $1 AND classe_id = $2',
      [etudiantId, classeId]
    );
    return r.rowCount > 0;
  },

  async estPresent(examenId, etudiantId) {
    const r = await pool.query(
      `SELECT 1 FROM presences
       WHERE examen_id = $1 AND etudiant_id = $2 AND type_epreuve = 'normale' AND present`,
      [examenId, etudiantId]
    );
    return r.rowCount > 0;
  },

  async enregistrer({ examen_id, etudiant_id, type_epreuve, valeur }) {
    await pool.query(
      `INSERT INTO notes (examen_id, etudiant_id, type_epreuve, valeur)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (examen_id, etudiant_id, type_epreuve) DO UPDATE SET valeur = EXCLUDED.valeur`,
      [examen_id, etudiant_id, type_epreuve, valeur]
    );
  },

  async supprimer({ examen_id, etudiant_id, type_epreuve }) {
    await pool.query(
      'DELETE FROM notes WHERE examen_id = $1 AND etudiant_id = $2 AND type_epreuve = $3',
      [examen_id, etudiant_id, type_epreuve]
    );
  },

  // Étudiants présents qui n'ont pas encore de note à l'examen
  async manquantes(examenId) {
    const r = await pool.query(
      `SELECT COUNT(*)::int AS n
       FROM presences p
       WHERE p.examen_id = $1 AND p.type_epreuve = 'normale' AND p.present
         AND NOT EXISTS (
           SELECT 1 FROM notes n
           WHERE n.examen_id = p.examen_id AND n.etudiant_id = p.etudiant_id
             AND n.type_epreuve = 'normale'
         )`,
      [examenId]
    );
    return r.rows[0].n;
  },

  async majEtapes(examenId, champs) {
    const permis = ['correction', 'depouillement', 'transcription', 'affichage'];
    const cles = Object.keys(champs).filter((c) => permis.includes(c));
    const sets = cles.map((c, i) => `${c} = $${i + 1}`).join(', ');
    await pool.query(
      `UPDATE examens SET ${sets} WHERE id = $${cles.length + 1}`,
      [...cles.map((c) => champs[c]), examenId]
    );
  },
};

module.exports = Note;