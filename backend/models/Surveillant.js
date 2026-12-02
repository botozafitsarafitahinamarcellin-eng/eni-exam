const pool = require('../config/db');

const BASE = `
  SELECT s.id, s.titre, s.nom, s.contact,
         (SELECT COUNT(*)::int FROM affectation_surveillants x WHERE x.surveillant_id = s.id) AS nb_affectations
  FROM surveillants s`;

const Surveillant = {
  async lister({ recherche, annee_id } = {}) {
    const valeurs = [];
    const conditions = [];
    let parametreAnnee;
    if (annee_id) {
      valeurs.push(annee_id);
      parametreAnnee = `$${valeurs.length}`;
      conditions.push(`s.annee_id = ${parametreAnnee}`);
    }
    if (recherche) {
      valeurs.push(`%${recherche}%`);
      conditions.push(`s.nom ILIKE $${valeurs.length}`);
    }
    const filtreAnneeAffectation = parametreAnnee
      ? ` AND c.annee_id = ${parametreAnnee}`
      : '';
    const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';
    const r = await pool.query(
      `SELECT s.id, s.titre, s.nom, s.contact,
              (SELECT COUNT(*)::int
               FROM affectation_surveillants x
               JOIN affectations a ON a.id = x.affectation_id
               JOIN classes c ON c.id = a.classe_id
               WHERE x.surveillant_id = s.id${filtreAnneeAffectation}) AS nb_affectations
       FROM surveillants s${where}
       ORDER BY s.nom`,
      valeurs
    );
    return r.rows;
  },

  async trouver(id) {
    const r = await pool.query(`${BASE} WHERE s.id = $1`, [id]);
    return r.rows[0];
  },

  async creer({ titre, nom, contact }) {
    const r = await pool.query(
      'INSERT INTO surveillants (titre, nom, contact) VALUES ($1, $2, $3) RETURNING id',
      [titre, nom, contact]
    );
    return r.rows[0].id;
  },

  async modifier(id, { titre, nom, contact }) {
    await pool.query('UPDATE surveillants SET titre = $1, nom = $2, contact = $3 WHERE id = $4', [titre, nom, contact, id]);
  },

  // Un surveillant est « utilisé » s'il est affecté à une classe ou a signé une décharge
  async estUtilise(id) {
    const r = await pool.query(
      `SELECT (
         EXISTS (SELECT 1 FROM affectation_surveillants WHERE surveillant_id = $1)
         OR EXISTS (SELECT 1 FROM decharges WHERE surveillant_id = $1)
       ) AS utilise`,
      [id]
    );
    return r.rows[0].utilise;
  },

  async supprimer(id) {
    await pool.query('DELETE FROM surveillants WHERE id = $1', [id]);
  },
};

module.exports = Surveillant;