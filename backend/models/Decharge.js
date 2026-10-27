const pool = require('../config/db');

const Decharge = {
  async jures(classeId, salleId) {
    const r = await pool.query(
      `SELECT DISTINCT sv.id, sv.titre, sv.nom, salle.nom AS salle
       FROM affectations a
       JOIN salle_surveillants s
         ON s.salle_id = a.salle_id AND s.responsable_decharge
       JOIN surveillants sv ON sv.id = s.surveillant_id
       JOIN salles salle ON salle.id = a.salle_id
       WHERE a.classe_id = $1 AND a.salle_id = $2
       ORDER BY sv.id
       LIMIT 1`,
      [classeId, salleId]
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
      `SELECT DISTINCT ON (examen_id, ordre) *
       FROM (
         SELECT d.id, d.examen_id, d.ordre, d.etape, d.surveillant_id, d.enseignant_id,
                d.copies_attendues, d.copies_comptees, d.signature, d.signe_le, 1 AS version, d.unite
         FROM decharges d
         WHERE d.examen_id = $1 AND d.unite = 'enveloppes'
         UNION ALL
         SELECT c.id, c.examen_id, c.ordre, c.etape, c.surveillant_id, c.enseignant_id,
                c.copies_attendues, c.copies_comptees, c.signature, c.signe_le, c.version, c.unite
         FROM decharge_corrections c WHERE c.examen_id = $1 AND c.unite = 'enveloppes'
       ) versions
       ORDER BY examen_id, ordre, version DESC`,
      [examenId]
    );
    return r.rows;
  },

  async historique(examenId) {
    const r = await pool.query(
      `SELECT * FROM (
         SELECT d.id, d.examen_id, d.ordre, d.etape, d.surveillant_id, d.enseignant_id,
                d.copies_attendues, d.copies_comptees, d.signature, d.signe_le, 1 AS version, d.unite
         FROM decharges d WHERE d.examen_id = $1 AND d.unite = 'enveloppes'
         UNION ALL
         SELECT c.id, c.examen_id, c.ordre, c.etape, c.surveillant_id, c.enseignant_id,
                c.copies_attendues, c.copies_comptees, c.signature, c.signe_le, c.version, c.unite
         FROM decharge_corrections c WHERE c.examen_id = $1 AND c.unite = 'enveloppes'
       ) versions
       ORDER BY ordre, version`,
      [examenId]
    );
    return r.rows;
  },

  async retourActif(examenId) {
    const r = await pool.query(
      `SELECT *, copies_attendues AS enveloppes_attendues,
                copies_comptees AS enveloppes_comptees
       FROM decharge_retours
       WHERE examen_id = $1 AND unite = 'enveloppes' AND resolue_le IS NULL
       ORDER BY demande_le DESC
       LIMIT 1`,
      [examenId]
    );
    return r.rows[0] || null;
  },

  async demanderRetour(retour) {
    const r = await pool.query(
      `INSERT INTO decharge_retours
         (examen_id, ordre_retourne, ordre_declencheur, copies_attendues, copies_comptees, unite)
       VALUES ($1, $2, $3, $4, $5, 'enveloppes')
       RETURNING *`,
      [retour.examen_id, retour.ordre_retourne, retour.ordre_declencheur,
       retour.copies_attendues, retour.copies_comptees]
    );
    return r.rows[0];
  },

  async resoudreRetour(id, client = pool) {
    await client.query(
      'UPDATE decharge_retours SET resolue_le = NOW() WHERE id = $1 AND resolue_le IS NULL',
      [id]
    );
  },

  async ajouter(d) {
    const r = await pool.query(
      `INSERT INTO decharges (examen_id, ordre, etape, surveillant_id, enseignant_id,
                              copies_attendues, copies_comptees, signature, unite)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'enveloppes') RETURNING id, signe_le`,
      [d.examen_id, d.ordre, d.etape, d.surveillant_id, d.enseignant_id,
       d.copies_attendues, d.copies_comptees, d.signature]
    );
    return r.rows[0];
  },

  async ajouterCorrection(d, retourId) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM examens WHERE id = $1 FOR UPDATE', [d.examen_id]);
      const originale = await client.query(
        'SELECT id FROM decharges WHERE examen_id = $1 AND ordre = $2',
        [d.examen_id, d.ordre]
      );
      if (!originale.rowCount) throw new Error('Signature initiale introuvable pour cette correction.');
      await client.query(
        `INSERT INTO decharge_corrections
           (decharge_id, examen_id, ordre, version, etape, surveillant_id, enseignant_id,
            copies_attendues, copies_comptees, signature, unite)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'enveloppes')`,
        [originale.rows[0].id, d.examen_id, d.ordre, d.version, d.etape,
         d.surveillant_id, d.enseignant_id, d.copies_attendues, d.copies_comptees, d.signature]
      );
      await this.resoudreRetour(retourId, client);
      await client.query('COMMIT');
    } catch (erreur) {
      await client.query('ROLLBACK');
      throw erreur;
    } finally {
      client.release();
    }
  },

  async modifierSignature(d) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM examens WHERE id = $1 FOR UPDATE', [d.examen_id]);
      const originale = await client.query(
        'SELECT id FROM decharges WHERE examen_id = $1 AND ordre = $2 AND unite = $3',
        [d.examen_id, d.ordre, d.unite]
      );
      if (!originale.rowCount) throw new Error('Signature initiale introuvable.');
      const version = await client.query(
        `SELECT COALESCE(MAX(version), 1) + 1 AS prochaine
         FROM (
           SELECT 1 AS version
           FROM decharges
           WHERE examen_id = $1 AND ordre = $2 AND unite = $3
           UNION ALL
           SELECT version
           FROM decharge_corrections
           WHERE examen_id = $1 AND ordre = $2 AND unite = $3
         ) versions`,
        [d.examen_id, d.ordre, d.unite]
      );
      await client.query(
        `INSERT INTO decharge_corrections
           (decharge_id, examen_id, ordre, version, etape, surveillant_id, enseignant_id,
            copies_attendues, copies_comptees, signature, unite)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [originale.rows[0].id, d.examen_id, d.ordre, version.rows[0].prochaine, d.etape,
         d.surveillant_id, d.enseignant_id, d.copies_attendues, d.copies_comptees,
         d.signature, d.unite]
      );
      await client.query('COMMIT');
    } catch (erreur) {
      await client.query('ROLLBACK');
      throw erreur;
    } finally {
      client.release();
    }
  },
};

module.exports = Decharge;