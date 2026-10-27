const pool = require('../config/db');

const ETUDIANTS_ADMIS = `
  (
    e.classe_id = $2
    OR (
      $3 = 'rattrapage'
      AND e.classe_id <> $2
      AND EXISTS (
        SELECT 1
        FROM affectations a
        WHERE a.classe_id = e.classe_id
          AND a.salle_id = $4
      )
    )
  )`;

const Presence = {
  async effectif(examen) {
    const r = await pool.query(
      `SELECT COUNT(*)::int AS n
       FROM etudiants e
       WHERE e.classe_id = $1
          OR (
            $2 = 'rattrapage'
            AND e.classe_id <> $1
            AND EXISTS (
              SELECT 1 FROM affectations a
              WHERE a.classe_id = e.classe_id AND a.salle_id = $3
            )
          )`,
      [examen.classe_id, examen.type_session, examen.salle_id]
    );
    return r.rows[0].n;
  },

  async compterPresents(examen) {
    const r = await pool.query(
      `SELECT COUNT(*)::int AS n
       FROM presences p
       JOIN etudiants e ON e.id = p.etudiant_id
       WHERE p.examen_id = $1 AND p.type_epreuve = 'normale' AND p.present
         AND ${ETUDIANTS_ADMIS}`,
      [examen.id, examen.classe_id, examen.type_session, examen.salle_id]
    );
    return r.rows[0].n;
  },

  async etudiantAdmis(etudiantId, examen) {
    const r = await pool.query(
      `SELECT e.id, e.nom, e.matricule, e.classe_id,
              c.niveau, c.parcours, c.groupe
       FROM etudiants e
       JOIN classes c ON c.id = e.classe_id
       WHERE e.id = $1 AND (
         e.classe_id = $2
         OR (
           $3 = 'rattrapage'
           AND e.classe_id <> $2
           AND EXISTS (
             SELECT 1 FROM affectations a
             WHERE a.classe_id = e.classe_id AND a.salle_id = $4
           )
         )
       )`,
      [etudiantId, examen.classe_id, examen.type_session, examen.salle_id]
    );
    return r.rows[0];
  },

  async liste(examen) {
    const r = await pool.query(
      `SELECT e.id AS etudiant_id, e.matricule, e.nom, e.classe_id,
              c.niveau, c.parcours, c.groupe,
              COALESCE(p.present, FALSE) AS present, p.methode, p.heure_arrivee
       FROM etudiants e
       JOIN classes c ON c.id = e.classe_id
       LEFT JOIN presences p ON p.etudiant_id = e.id AND p.examen_id = $1 AND p.type_epreuve = 'normale'
       WHERE ${ETUDIANTS_ADMIS}
       ORDER BY CASE WHEN e.classe_id = $2 THEN 0 ELSE 1 END,
                c.niveau, c.parcours, c.groupe, e.nom`,
      [examen.id, examen.classe_id, examen.type_session, examen.salle_id]
    );
    return r.rows;
  },

  async derniers(examen, n) {
    const r = await pool.query(
      `SELECT e.id AS etudiant_id, e.matricule, e.nom, e.classe_id,
              c.niveau, c.parcours, c.groupe, p.methode, p.heure_arrivee
       FROM presences p
       JOIN etudiants e ON e.id = p.etudiant_id
       JOIN classes c ON c.id = e.classe_id
       WHERE p.examen_id = $1 AND p.type_epreuve = 'normale' AND p.present
         AND ${ETUDIANTS_ADMIS}
       ORDER BY p.heure_arrivee DESC NULLS LAST
       LIMIT $5`,
      [examen.id, examen.classe_id, examen.type_session, examen.salle_id, n]
    );
    return r.rows;
  },

  // Reconnaissance faciale : ne fait rien si l'étudiant est déjà présent
  async marquerFaciale(examenId, etudiantId) {
    const r = await pool.query(
      `INSERT INTO presences (examen_id, etudiant_id, type_epreuve, present, methode, heure_arrivee)
       VALUES ($1, $2, 'normale', TRUE, 'faciale', NOW())
       ON CONFLICT (examen_id, etudiant_id, type_epreuve)
       DO UPDATE SET present = TRUE, methode = 'faciale', heure_arrivee = NOW()
       WHERE presences.present = FALSE
       RETURNING *`,
      [examenId, etudiantId]
    );
    return r.rows[0];
  },

  async marquerManuelle(examenId, etudiantId, present) {
    const r = await pool.query(
      `INSERT INTO presences (examen_id, etudiant_id, type_epreuve, present, methode, heure_arrivee)
       VALUES ($1, $2, 'normale', $3, 'manuelle', CASE WHEN $3 THEN NOW() ELSE NULL END)
       ON CONFLICT (examen_id, etudiant_id, type_epreuve)
       DO UPDATE SET present = EXCLUDED.present, methode = 'manuelle',
                     heure_arrivee = CASE WHEN EXCLUDED.present THEN NOW() ELSE NULL END
       RETURNING *`,
      [examenId, etudiantId, present]
    );
    return r.rows[0];
  },

  // Absents aux examens terminés d'une session (liste de rattrapage)
  async absentsDeSession(sessionId) {
    const r = await pool.query(
      `SELECT e.id AS etudiant_id, e.matricule, e.nom,
              c.niveau, c.parcours, c.groupe,
              m.intitule AS matiere, x.id AS examen_id,
              to_char(x.date_examen, 'YYYY-MM-DD') AS date_examen
       FROM examens x
       JOIN classes c ON c.id = x.classe_id
       JOIN etudiants e ON e.classe_id = x.classe_id
       JOIN matieres m ON m.id = x.matiere_id
       WHERE x.session_id = $1
         AND (x.date_examen + x.heure_fin) < NOW()
         AND NOT EXISTS (
           SELECT 1 FROM presences p
           WHERE p.examen_id = x.id AND p.etudiant_id = e.id
             AND p.type_epreuve = 'normale' AND p.present
         )
       ORDER BY c.niveau, c.parcours, c.groupe, e.nom, m.intitule`,
      [sessionId]
    );
    return r.rows;
  },
};

module.exports = Presence;