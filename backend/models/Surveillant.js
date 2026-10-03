const pool = require('../config/db');

const BASE = `
  SELECT s.id, s.nom, s.contact,
         (SELECT COUNT(*)::int FROM affectation_surveillants x WHERE x.surveillant_id = s.id) AS nb_affectations
  FROM surveillants s`;

const Surveillant = {
  async lister({ recherche } = {}) {
    if (recherche) {
      const r = await pool.query(`${BASE} WHERE s.nom ILIKE $1 ORDER BY s.nom`, [`%${recherche}%`]);
      return r.rows;
    }
    const r = await pool.query(`${BASE} ORDER BY s.nom`);
    return r.rows;
  },

  async trouver(id) {
    const r = await pool.query(`${BASE} WHERE s.id = $1`, [id]);
    return r.rows[0];
  },

  async creer({ nom, contact }) {
    const r = await pool.query(
      'INSERT INTO surveillants (nom, contact) VALUES ($1, $2) RETURNING id',
      [nom, contact]
    );
    return r.rows[0].id;
  },

  async modifier(id, { nom, contact }) {
    await pool.query('UPDATE surveillants SET nom = $1, contact = $2 WHERE id = $3', [nom, contact, id]);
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