const pool = require('../config/db');

const BASE = `
  SELECT m.id, m.intitule, m.niveau, m.parcours, m.mode_evaluation, m.semestre,
         COALESCE((
           SELECT json_agg(mc.classe_id ORDER BY c.niveau, c.parcours, c.groupe)
           FROM matiere_classes mc
           JOIN classes c ON c.id = mc.classe_id
           WHERE mc.matiere_id = m.id
         ), '[]'::json) AS classes_ids,
         COALESCE((
           SELECT json_agg(json_build_object('id', c.id, 'niveau', c.niveau,
                                             'parcours', c.parcours, 'groupe', c.groupe)
                           ORDER BY c.niveau, c.parcours, c.groupe)
           FROM matiere_classes mc
           JOIN classes c ON c.id = mc.classe_id
           WHERE mc.matiere_id = m.id
         ), '[]'::json) AS classes,
         COALESCE((
           SELECT json_agg(json_build_object('id', e.id, 'nom', e.nom) ORDER BY e.nom)
           FROM enseignant_matieres em
           JOIN enseignants e ON e.id = em.enseignant_id
           WHERE em.matiere_id = m.id
         ), '[]'::json) AS enseignants
  FROM matieres m`;

const Matiere = {
  async lister({ niveau, parcours, recherche, semestre } = {}) {
    const cond = [];
    const val = [];
    const ajouter = (sql, v) => {
      val.push(v);
      cond.push(sql.replaceAll('?', `$${val.length}`));
    };
    if (niveau) {
      val.push(niveau);
      cond.push(`EXISTS (SELECT 1 FROM matiere_classes mc JOIN classes c ON c.id = mc.classe_id WHERE mc.matiere_id = m.id AND c.niveau = $${val.length})`);
    }
    if (parcours) {
      val.push(parcours);
      cond.push(`EXISTS (SELECT 1 FROM matiere_classes mc JOIN classes c ON c.id = mc.classe_id WHERE mc.matiere_id = m.id AND c.parcours = $${val.length})`);
    }
    if (semestre) ajouter('m.semestre = ?', semestre);
    if (recherche) ajouter('m.intitule ILIKE ?', `%${recherche}%`);
    const where = cond.length ? ` WHERE ${cond.join(' AND ')}` : '';
    const r = await pool.query(`${BASE}${where} ORDER BY m.niveau, m.parcours, m.semestre NULLS LAST, m.intitule`, val);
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

  async classes(ids) {
    const r = await pool.query(
      `SELECT id, annee_id, niveau, parcours, groupe
       FROM classes WHERE id = ANY($1::int[]) ORDER BY id`,
      [ids]
    );
    return r.rows;
  },

  async classesParAnneeEtNiveau(anneeId, niveau) {
    const r = await pool.query(
      `SELECT id, annee_id, niveau, parcours, groupe
       FROM classes WHERE annee_id = $1 AND niveau = $2 ORDER BY parcours, groupe, id`,
      [anneeId, niveau]
    );
    return r.rows;
  },

  async nombreExamens(id) {
    const r = await pool.query('SELECT COUNT(*)::int AS n FROM examens WHERE matiere_id = $1', [id]);
    return r.rows[0].n;
  },

  async creer({ intitule, mode_evaluation, semestre, classes }) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const classesR = await client.query(
        `SELECT id, annee_id, niveau, parcours, groupe
         FROM classes WHERE id = ANY($1::int[]) ORDER BY id`,
        [classes]
      );
      if (!classes.length || classesR.rowCount !== classes.length ||
          classesR.rows.some((c) => c.annee_id !== classesR.rows[0].annee_id)) {
        const err = new Error('Les classes sélectionnées sont invalides ou appartiennent à des années différentes.');
        err.status = 400;
        throw err;
      }
      const premiere = classesR.rows[0];
      const r = await client.query(
        `INSERT INTO matieres
           (intitule, niveau, parcours, groupe, mode_evaluation, semestre, annee_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [intitule, premiere.niveau, premiere.parcours, premiere.groupe, mode_evaluation, semestre, premiere.annee_id]
      );
      const id = r.rows[0].id;
      await client.query(
        `INSERT INTO matiere_classes (matiere_id, classe_id)
         SELECT $1, unnest($2::int[])`,
        [id, classes]
      );
      await client.query('COMMIT');
      return id;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async modifier(id, { intitule, mode_evaluation, semestre, classes }) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const classesR = await client.query(
        `SELECT id, annee_id, niveau, parcours, groupe
         FROM classes WHERE id = ANY($1::int[]) ORDER BY id`,
        [classes]
      );
      if (!classes.length || classesR.rowCount !== classes.length ||
          classesR.rows.some((c) => c.annee_id !== classesR.rows[0].annee_id)) {
        const err = new Error('Les classes sélectionnées sont invalides ou appartiennent à des années différentes.');
        err.status = 400;
        throw err;
      }
      const matiereAnnee = await client.query('SELECT annee_id FROM matieres WHERE id = $1', [id]);
      if (!matiereAnnee.rowCount || matiereAnnee.rows[0].annee_id !== classesR.rows[0].annee_id) {
        const err = new Error('Les classes doivent appartenir à l’année de la matière.');
        err.status = 400;
        throw err;
      }
      const premiere = classesR.rows[0];
      await client.query(
        `UPDATE matieres
         SET intitule = $1, niveau = $2, parcours = $3, groupe = $4,
             mode_evaluation = $5, semestre = $6
         WHERE id = $7`,
        [intitule, premiere.niveau, premiere.parcours, premiere.groupe, mode_evaluation, semestre, id]
      );
      await client.query('DELETE FROM matiere_classes WHERE matiere_id = $1', [id]);
      await client.query(
        `INSERT INTO matiere_classes (matiere_id, classe_id)
         SELECT $1, unnest($2::int[])`,
        [id, classes]
      );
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