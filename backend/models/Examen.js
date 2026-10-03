const pool = require('../config/db');

const BASE = `
  SELECT x.id, x.session_id,
         to_char(x.date_examen, 'YYYY-MM-DD') AS date_examen,
         to_char(x.heure_debut, 'HH24:MI') AS heure_debut,
         to_char(x.heure_fin, 'HH24:MI') AS heure_fin,
         x.matiere_id, m.intitule AS matiere, m.mode_evaluation,
         x.classe_id, c.niveau, c.parcours, c.groupe,
         x.salle_id, s.nom AS salle,
         x.enseignant_id, en.nom AS enseignant,
         x.correction, x.depouillement, x.transcription, x.affichage,
         COALESCE((
           SELECT json_agg(json_build_object('id', sv.id, 'nom', sv.nom) ORDER BY sv.id)
           FROM affectations a
           JOIN affectation_surveillants asv ON asv.affectation_id = a.id
           JOIN surveillants sv ON sv.id = asv.surveillant_id
           WHERE a.classe_id = x.classe_id
         ), '[]'::json) AS surveillants
  FROM examens x
  JOIN matieres m ON m.id = x.matiere_id
  JOIN classes c ON c.id = x.classe_id
  JOIN salles s ON s.id = x.salle_id
  JOIN enseignants en ON en.id = x.enseignant_id`;

const Examen = {
  async lister({ du, au, classe_id, session_id } = {}) {
    const cond = [];
    const val = [];
    const ajouter = (sql, v) => {
      val.push(v);
      cond.push(sql.replaceAll('?', `$${val.length}`));
    };
    if (du) ajouter('x.date_examen >= ?::date', du);
    if (au) ajouter('x.date_examen <= ?::date', au);
    if (classe_id) ajouter('x.classe_id = ?', classe_id);
    if (session_id) ajouter('x.session_id = ?', session_id);
    const where = cond.length ? ` WHERE ${cond.join(' AND ')}` : '';
    const r = await pool.query(`${BASE}${where} ORDER BY x.date_examen, x.heure_debut`, val);
    return r.rows;
  },

  async trouver(id) {
    const r = await pool.query(`${BASE} WHERE x.id = $1`, [id]);
    return r.rows[0];
  },

  // Salle et surveillants viennent de l'affectation de la classe
  async contexteClasse(classeId) {
    const r = await pool.query(
      `SELECT a.id, a.salle_id,
              COALESCE(array_agg(s.surveillant_id) FILTER (WHERE s.surveillant_id IS NOT NULL), '{}') AS surveillants
       FROM affectations a
       LEFT JOIN affectation_surveillants s ON s.affectation_id = a.id
       WHERE a.classe_id = $1
       GROUP BY a.id`,
      [classeId]
    );
    return r.rows[0];
  },

  async matierePourClasse(matiereId, classeId) {
    const r = await pool.query(
      `SELECT m.id FROM matieres m
       JOIN classes c ON c.niveau = m.niveau AND c.parcours = m.parcours
       WHERE m.id = $1 AND c.id = $2`,
      [matiereId, classeId]
    );
    return r.rows[0];
  },

  async correcteurs(matiereId) {
    const r = await pool.query(
      'SELECT enseignant_id FROM enseignant_matieres WHERE matiere_id = $1 ORDER BY enseignant_id',
      [matiereId]
    );
    return r.rows.map((l) => l.enseignant_id);
  },

  // Examens qui se chevauchent avec le créneau demandé
  async conflits({ date, debut, fin, salle_id, enseignant_id, classe_id, surveillants, ignorerId }) {
    const r = await pool.query(
      `SELECT x.id, m.intitule AS matiere, c.niveau, c.parcours, c.groupe,
              to_char(x.heure_debut, 'HH24:MI') AS heure_debut,
              to_char(x.heure_fin, 'HH24:MI') AS heure_fin,
              (x.salle_id = $4) AS salle,
              (x.enseignant_id = $5) AS enseignant,
              (x.classe_id = $6) AS classe,
              EXISTS (
                SELECT 1 FROM affectations a
                JOIN affectation_surveillants s ON s.affectation_id = a.id
                WHERE a.classe_id = x.classe_id AND s.surveillant_id = ANY($7::int[])
              ) AS surveillant
       FROM examens x
       JOIN matieres m ON m.id = x.matiere_id
       JOIN classes c ON c.id = x.classe_id
       WHERE x.date_examen = $1::date
         AND x.heure_debut < $3::time
         AND x.heure_fin > $2::time
         AND ($8::int IS NULL OR x.id <> $8::int)`,
      [date, debut, fin, salle_id, enseignant_id, classe_id, surveillants, ignorerId]
    );
    return r.rows.filter((c) => c.salle || c.enseignant || c.classe || c.surveillant);
  },

  async creer(d) {
    const r = await pool.query(
      `INSERT INTO examens (session_id, date_examen, heure_debut, heure_fin,
                            matiere_id, classe_id, salle_id, enseignant_id)
       VALUES ($1, $2::date, $3::time, $4::time, $5, $6, $7, $8) RETURNING id`,
      [d.session_id, d.date_examen, d.heure_debut, d.heure_fin,
       d.matiere_id, d.classe_id, d.salle_id, d.enseignant_id]
    );
    return r.rows[0].id;
  },

  async modifier(id, d) {
    await pool.query(
      `UPDATE examens SET session_id = $1, date_examen = $2::date, heure_debut = $3::time,
              heure_fin = $4::time, matiere_id = $5, classe_id = $6, salle_id = $7, enseignant_id = $8
       WHERE id = $9`,
      [d.session_id, d.date_examen, d.heure_debut, d.heure_fin,
       d.matiere_id, d.classe_id, d.salle_id, d.enseignant_id, id]
    );
  },

  async supprimer(id) {
    await pool.query('DELETE FROM examens WHERE id = $1', [id]);
  },
};

module.exports = Examen;