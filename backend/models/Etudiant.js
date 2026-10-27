const pool = require('../config/db');

const BASE = `
  SELECT e.id, e.matricule, e.nom, e.enrole, e.classe_id, e.annee_id,
         c.niveau, c.parcours, c.groupe
  FROM etudiants e
  JOIN classes c ON c.id = e.classe_id`;

const Etudiant = {
  async lister({ annee_id, niveau, parcours, groupe, recherche, enrole } = {}) {
    const cond = [];
    const val = [];
    const ajouter = (sql, v) => {
      val.push(v);
      cond.push(sql.replaceAll('?', `$${val.length}`));
    };
    if (annee_id) ajouter('e.annee_id = ?', annee_id);
    if (niveau) ajouter('c.niveau = ?', niveau);
    if (parcours) ajouter('c.parcours = ?', parcours);
    if (groupe) ajouter('c.groupe = ?', groupe);
    if (enrole === 'true' || enrole === true) ajouter('e.enrole = ?::boolean', true);
    if (enrole === 'false' || enrole === false) ajouter('e.enrole = ?::boolean', false);
    if (recherche) ajouter('(e.nom ILIKE ? OR e.matricule ILIKE ?)', `%${recherche}%`);
    const where = cond.length ? ` WHERE ${cond.join(' AND ')}` : '';
    const r = await pool.query(`${BASE}${where} ORDER BY e.nom`, val);
    return r.rows;
  },

  async trouver(id) {
    const r = await pool.query(`${BASE} WHERE e.id = $1`, [id]);
    return r.rows[0];
  },

  async trouverOuCreerClasse({ annee_id, niveau, parcours, groupe }) {
    const r = await pool.query(
      `INSERT INTO classes (annee_id, niveau, parcours, groupe) VALUES ($1, $2, $3, $4)
       ON CONFLICT (annee_id, niveau, parcours, groupe) DO UPDATE SET niveau = EXCLUDED.niveau
       RETURNING id`,
      [annee_id, niveau, parcours, groupe]
    );
    return r.rows[0].id;
  },

  async creer({ matricule, nom, classe_id }) {
    const r = await pool.query(
      `INSERT INTO etudiants (matricule, nom, classe_id, annee_id)
       SELECT $1::text, $2::text, c.id, c.annee_id FROM classes c WHERE c.id = $3
       RETURNING id`,
      [matricule, nom, classe_id]
    );
    return r.rows[0].id;
  },

  async modifier(id, { matricule, nom, classe_id }) {
    await pool.query(
      'UPDATE etudiants SET matricule = $1, nom = $2, classe_id = $3 WHERE id = $4',
      [matricule, nom, classe_id, id]
    );
  },

  async supprimer(id) {
    await pool.query('DELETE FROM etudiants WHERE id = $1', [id]);
  },

  async enregistrerEmpreintes(etudiantId, descripteurs, photoFaciale) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM empreintes_faciales WHERE etudiant_id = $1', [etudiantId]);
      for (const d of descripteurs) {
        await client.query(
          `INSERT INTO empreintes_faciales (etudiant_id, descripteur, consentement)
           VALUES ($1, $2::jsonb, TRUE)`,
          [etudiantId, JSON.stringify(d)]
        );
      }
      await client.query(
        'UPDATE etudiants SET enrole = TRUE, photo_faciale = $1 WHERE id = $2',
        [photoFaciale, etudiantId]
      );
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  },

  async empreintesParClasse(classeId) {
    const r = await pool.query(
      `SELECT e.id AS etudiant_id, e.matricule, e.nom, f.descripteur
       FROM empreintes_faciales f
       JOIN etudiants e ON e.id = f.etudiant_id
       WHERE e.classe_id = $1
       ORDER BY e.id, f.id`,
      [classeId]
    );
    return r.rows;
  },

  async empreintesParExamen(examenId) {
    const r = await pool.query(
      `SELECT e.id AS etudiant_id, e.matricule, e.nom, f.descripteur
       FROM examens x
       JOIN sessions se ON se.id = x.session_id
       JOIN etudiants e ON (
         e.classe_id = x.classe_id
         OR (
           se.type = 'rattrapage'
           AND EXISTS (
             SELECT 1 FROM affectations a
             WHERE a.classe_id = e.classe_id AND a.salle_id = x.salle_id
           )
         )
       )
       JOIN empreintes_faciales f ON f.etudiant_id = e.id
       WHERE x.id = $1
       ORDER BY CASE WHEN e.classe_id = x.classe_id THEN 0 ELSE 1 END, e.id, f.id`,
      [examenId]
    );
    return r.rows;
  },

  async photosFaciales(anneeId) {
    const r = await pool.query(
      `SELECT id AS etudiant_id, photo_faciale
       FROM etudiants
       WHERE annee_id = $1 AND enrole = TRUE AND photo_faciale IS NOT NULL`,
      [anneeId]
    );
    return r.rows;
  },
};

module.exports = Etudiant;