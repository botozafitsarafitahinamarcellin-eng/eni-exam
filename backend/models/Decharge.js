const pool = require('../config/db');

const Decharge = {
  async jures(classeId) {
    const r = await pool.query(
      `SELECT sv.id, sv.nom
       FROM affectations a
       JOIN affectation_surveillants s ON s.affectation_id = a.id
       JOIN surveillants sv ON sv.id = s.surveillant_id
       WHERE a.classe_id = $1
       ORDER BY sv.id`,
      [classeId]
    );
    return r.rows;
  },

  async presents(examenId) {
    const r = await pool.query(
      `SELECT COUNT(*)::int AS n FROM presences
       WHERE examen_id = $1 AND type_epreuve = 'normale' AND present`,
      [examenId]
    );
    return r.rows[0].n;
  },

  async signees(examenId) {
    const r = await pool.query(
      'SELECT * FROM decharges WHERE examen_id = $1 ORDER BY ordre',
      [examenId]
    );
    return r.rows;
  },

  async ajouter(d) {
    const r = await pool.query(
      `INSERT INTO decharges (examen_id, ordre, etape, surveillant_id, enseignant_id,
                              copies_attendues, copies_comptees, signature)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id, signe_le`,
      [d.examen_id, d.ordre, d.etape, d.surveillant_id, d.enseignant_id,
       d.copies_attendues, d.copies_comptees, d.signature]
    );
    return r.rows[0];
  },
};

module.exports = Decharge;