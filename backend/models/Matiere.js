const pool = require('../config/db');

const BASE = `
  SELECT m.id, m.intitule, m.niveau, m.parcours, m.mode_evaluation,
         COALESCE((
           SELECT json_agg(json_build_object('id', e.id, 'nom', e.nom) ORDER BY e.nom)
           FROM enseignant_matieres em
           JOIN enseignants e ON e.id = em.enseignant_id
           WHERE em.matiere_id = m.id
         ), '[]'::json) AS enseignants
  FROM matieres m`;

const Matiere = {
  async lister({ niveau, parcours, recherche } = {}) {
    const cond = [];
    const val = [];
    const ajouter = (sql, v) => {
      val.push(v);
      cond.push(sql.replaceAll('?', `$${val.length}`));
    };
    if (niveau) ajouter('m.niveau = ?', niveau);
    if (parcours) ajouter('m.parcours = ?', parcours);
    if (recherche) ajouter('m.intitule ILIKE ?', `%${recherche}%`);
    const where = cond.length ? ` WHERE ${cond.join(' AND ')}` : '';
    const r = await pool.query(`${BASE}${where} ORDER BY m.niveau, m.parcours, m.intitule`, val);
    return r.rows;
  },

  async trouver(id) {
    const r = await pool.query(`${BASE} WHERE m.id = $1`, [id]);
    return r.rows[0];
  },

  async compterEnseignants(ids) {
    const r = await pool.query(
      'SELECT COUNT(*)::int AS n FROM enseignants WHERE id = ANY($1::int[])',
      [ids]
    );
    return r.rows[0].n;
  },

  async nombreExamens(id) {
    const r = await pool.query('SELECT COUNT(*)::int AS n FROM examens WHERE matiere_id = $1', [id]);
    return r.rows[0].n;
  },

  async creer({ intitule, niveau, parcours, mode_evaluation, enseignants }) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const r = await client.query(
        `INSERT INTO matieres (intitule, niveau, parcours, mode_evaluation)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [intitule, niveau, parcours, mode_evaluation]
      );
      const id = r.rows[0].id;
      for (const e of enseignants) {
        await client.query(
          'INSERT INTO enseignant_matieres (enseignant_id, matiere_id) VALUES ($1, $2)',
          [e, id]
        );
      }
      await client.query('COMMIT');
      return id;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async modifier(id, { intitule, niveau, parcours, mode_evaluation, enseignants }) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE matieres SET intitule = $1, niveau = $2, parcours = $3, mode_evaluation = $4
         WHERE id = $5`,
        [intitule, niveau, parcours, mode_evaluation, id]
      );
      if (enseignants !== undefined) {
        await client.query('DELETE FROM enseignant_matieres WHERE matiere_id = $1', [id]);
        for (const e of enseignants) {
          await client.query(
            'INSERT INTO enseignant_matieres (enseignant_id, matiere_id) VALUES ($1, $2)',
            [e, id]
          );
        }
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async supprimer(id) {
    await pool.query('DELETE FROM matieres WHERE id = $1', [id]);
  },
};

module.exports = Matiere;