const pool = require('../config/db');

const AFFECTATIONS = `
  SELECT a.id, a.salle_id, a.classe_id, s.nom AS salle, s.capacite,
         c.niveau, c.parcours, c.groupe,
         (SELECT COUNT(*)::int FROM etudiants e WHERE e.classe_id = a.classe_id) AS effectif,
         COALESCE((
           SELECT json_agg(json_build_object('id', sv.id, 'nom', sv.nom) ORDER BY sv.id)
           FROM affectation_surveillants x
           JOIN surveillants sv ON sv.id = x.surveillant_id
           WHERE x.affectation_id = a.id
         ), '[]'::json) AS surveillants
  FROM affectations a
  JOIN salles s ON s.id = a.salle_id
  JOIN classes c ON c.id = a.classe_id`;

const Salle = {
  // ---------- Salles ----------
  async lister() {
    const r = await pool.query('SELECT * FROM salles ORDER BY nom');
    return r.rows;
  },

  async trouver(id) {
    const r = await pool.query('SELECT * FROM salles WHERE id = $1', [id]);
    return r.rows[0];
  },

  async creer({ nom, capacite }) {
    const r = await pool.query(
      'INSERT INTO salles (nom, capacite) VALUES ($1, $2) RETURNING *',
      [nom, capacite]
    );
    return r.rows[0];
  },

  async modifier(id, { nom, capacite }) {
    const r = await pool.query(
      'UPDATE salles SET nom = $1, capacite = $2 WHERE id = $3 RETURNING *',
      [nom, capacite, id]
    );
    return r.rows[0];
  },

  async supprimer(id) {
    await pool.query('DELETE FROM salles WHERE id = $1', [id]);
  },

  async effectifMaxAffecte(salleId) {
    const r = await pool.query(
      `SELECT COALESCE(MAX(n), 0)::int AS max FROM (
         SELECT COUNT(e.id) AS n
         FROM affectations a
         LEFT JOIN etudiants e ON e.classe_id = a.classe_id
         WHERE a.salle_id = $1
         GROUP BY a.id
       ) t`,
      [salleId]
    );
    return r.rows[0].max;
  },

  // ---------- Affectations ----------
  async listerAffectations() {
    const r = await pool.query(`${AFFECTATIONS} ORDER BY s.nom, c.niveau, c.parcours, c.groupe`);
    return r.rows;
  },

  async trouverAffectation(id) {
    const r = await pool.query(`${AFFECTATIONS} WHERE a.id = $1`, [id]);
    return r.rows[0];
  },

  async affectationDeClasse(classeId) {
    const r = await pool.query('SELECT id FROM affectations WHERE classe_id = $1', [classeId]);
    return r.rows[0];
  },

  async classeExiste(classeId) {
    const r = await pool.query('SELECT id FROM classes WHERE id = $1', [classeId]);
    return r.rowCount > 0;
  },

  async niveauDejaAffecte(salleId, classeId, ignorerAffectationId = null) {
    const r = await pool.query(
      `SELECT 1
       FROM affectations a
       JOIN classes existante ON existante.id = a.classe_id
       JOIN classes demandee ON demandee.id = $2
       WHERE a.salle_id = $1
         AND existante.niveau = demandee.niveau
         AND existante.id <> demandee.id
         AND ($3::int IS NULL OR a.id <> $3)
       LIMIT 1`,
      [salleId, classeId, ignorerAffectationId]
    );
    return r.rowCount > 0;
  },

  async effectifClasse(classeId) {
    const r = await pool.query(
      'SELECT COUNT(*)::int AS n FROM etudiants WHERE classe_id = $1',
      [classeId]
    );
    return r.rows[0].n;
  },

  async nombreExamensClasse(classeId) {
    const r = await pool.query(
      'SELECT COUNT(*)::int AS n FROM examens WHERE classe_id = $1',
      [classeId]
    );
    return r.rows[0].n;
  },

  async creerAffectation({ salle_id, classe_id, surveillants }) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const a = await client.query(
        'INSERT INTO affectations (salle_id, classe_id) VALUES ($1, $2) RETURNING id',
        [salle_id, classe_id]
      );
      for (const s of surveillants) {
        await client.query(
          'INSERT INTO affectation_surveillants (affectation_id, surveillant_id) VALUES ($1, $2)',
          [a.rows[0].id, s]
        );
      }
      await client.query('COMMIT');
      return a.rows[0].id;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  },

  async modifierAffectation(id, { salle_id, surveillants }) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('UPDATE affectations SET salle_id = $1 WHERE id = $2', [salle_id, id]);
      await client.query('DELETE FROM affectation_surveillants WHERE affectation_id = $1', [id]);
      for (const s of surveillants) {
        await client.query(
          'INSERT INTO affectation_surveillants (affectation_id, surveillant_id) VALUES ($1, $2)',
          [id, s]
        );
      }
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  },

  async supprimerAffectation(id) {
    await pool.query('DELETE FROM affectations WHERE id = $1', [id]);
  },
};

module.exports = Salle;