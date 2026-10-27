const pool = require('../config/db');

const BASE = `
  SELECT e.id, e.titre, e.nom, e.contact,
         COALESCE((
           SELECT json_agg(
                    json_build_object('id', m.id, 'intitule', m.intitule,
                                      'semestre', m.semestre,
                                      'classes', COALESCE((
                                        SELECT json_agg(json_build_object('niveau', c.niveau,
                                                                          'parcours', c.parcours,
                                                                          'groupe', c.groupe)
                                                        ORDER BY c.niveau, c.parcours, c.groupe)
                                        FROM matiere_classes mc
                                        JOIN classes c ON c.id = mc.classe_id
                                        WHERE mc.matiere_id = m.id
                                      ), '[]'::json))
                    ORDER BY m.niveau, m.parcours, m.semestre, m.intitule)
           FROM enseignant_matieres em
           JOIN matieres m ON m.id = em.matiere_id
           WHERE em.enseignant_id = e.id
         ), '[]'::json) AS matieres
  FROM enseignants e`;

const Enseignant = {
  async lister({ niveau, parcours, classe_id, recherche } = {}) {
    const cond = [];
    const val = [];
    if (recherche) {
      val.push(`%${recherche}%`);
      cond.push(`e.nom ILIKE $${val.length}`);
    }
    const sousCond = [];
    if (niveau) {
      val.push(niveau);
      sousCond.push(`EXISTS (
        SELECT 1 FROM matiere_classes mc
        JOIN classes c ON c.id = mc.classe_id
        WHERE mc.matiere_id = m.id AND c.niveau = $${val.length})`);
    }
    if (parcours) {
      val.push(parcours);
      sousCond.push(`EXISTS (
        SELECT 1 FROM matiere_classes mc
        JOIN classes c ON c.id = mc.classe_id
        WHERE mc.matiere_id = m.id AND c.parcours = $${val.length})`);
    }
    if (classe_id) {
      val.push(classe_id);
      sousCond.push(`EXISTS (
        SELECT 1 FROM matiere_classes mc
        WHERE mc.matiere_id = m.id AND mc.classe_id = $${val.length})`);
    }
    if (sousCond.length) {
      cond.push(`EXISTS (
        SELECT 1 FROM enseignant_matieres em
        JOIN matieres m ON m.id = em.matiere_id
        WHERE em.enseignant_id = e.id AND ${sousCond.join(' AND ')})`);
    }
    const where = cond.length ? ` WHERE ${cond.join(' AND ')}` : '';
    const r = await pool.query(`${BASE}${where} ORDER BY e.nom`, val);
    return r.rows;
  },

  async trouver(id) {
    const r = await pool.query(`${BASE} WHERE e.id = $1`, [id]);
    return r.rows[0];
  },

  async compterMatieres(ids) {
    const r = await pool.query(
      'SELECT COUNT(*)::int AS n FROM matieres WHERE id = ANY($1::int[])',
      [ids]
    );
    return r.rows[0].n;
  },

  async nombreExamens(id) {
    const r = await pool.query('SELECT COUNT(*)::int AS n FROM examens WHERE enseignant_id = $1', [id]);
    return r.rows[0].n;
  },

  async creer({ titre, nom, contact, matieres }) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const r = await client.query(
        'INSERT INTO enseignants (titre, nom, contact) VALUES ($1, $2, $3) RETURNING id',
        [titre, nom, contact]
      );
      const id = r.rows[0].id;
      for (const m of matieres) {
        await client.query(
          'INSERT INTO enseignant_matieres (enseignant_id, matiere_id) VALUES ($1, $2)',
          [id, m]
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

  async modifier(id, { titre, nom, contact, matieres }) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('UPDATE enseignants SET titre = $1, nom = $2, contact = $3 WHERE id = $4', [titre, nom, contact, id]);
      if (matieres !== undefined) {
        await client.query('DELETE FROM enseignant_matieres WHERE enseignant_id = $1', [id]);
        for (const m of matieres) {
          await client.query(
            'INSERT INTO enseignant_matieres (enseignant_id, matiere_id) VALUES ($1, $2)',
            [id, m]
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
    await pool.query('DELETE FROM enseignants WHERE id = $1', [id]);
  },
};

module.exports = Enseignant;