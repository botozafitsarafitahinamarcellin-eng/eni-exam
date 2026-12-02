const express = require('express');
const pool = require('../config/db');

const router = express.Router();

// Les 4 sessions créées automatiquement avec chaque année
const SESSIONS = [
  { type: 'normale', semestre: 'S1' },
  { type: 'rattrapage', semestre: 'S1' },
  { type: 'normale', semestre: 'S2' },
  { type: 'rattrapage', semestre: 'S2' },
];

async function reprendreReferentiels(client, anneeId, dateDebut) {
  const precedente = await client.query(
    `SELECT id
     FROM annees_universitaires
     WHERE id <> $1 AND date_debut < $2::date
     ORDER BY date_debut DESC, id DESC
     LIMIT 1`,
    [anneeId, dateDebut]
  );
  if (!precedente.rowCount) return null;

  const anneePrecedenteId = precedente.rows[0].id;
  await client.query(
    `INSERT INTO classes (annee_id, niveau, parcours, groupe)
     SELECT $1, niveau, parcours, groupe
     FROM classes
     WHERE annee_id = $2
     ON CONFLICT (annee_id, niveau, parcours, groupe) DO NOTHING`,
    [anneeId, anneePrecedenteId]
  );

  const classes = await client.query(
    `SELECT source.niveau, source.parcours, source.groupe, cible.id
     FROM classes source
     JOIN classes cible
       ON cible.annee_id = $1
      AND cible.niveau = source.niveau
      AND cible.parcours = source.parcours
      AND cible.groupe = source.groupe
     WHERE source.annee_id = $2`,
    [anneeId, anneePrecedenteId]
  );
  const classeIds = new Map(
    classes.rows.map((classe) => [`${classe.niveau}|${classe.parcours}|${classe.groupe}`, classe.id])
  );

  const enseignants = await client.query(
    `SELECT id, titre, nom, contact
     FROM enseignants
     WHERE annee_id = $1
     ORDER BY id`,
    [anneePrecedenteId]
  );
  const enseignantIds = new Map();
  for (const enseignant of enseignants.rows) {
    const copie = await client.query(
      `INSERT INTO enseignants (titre, nom, contact, annee_id)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [enseignant.titre, enseignant.nom, enseignant.contact, anneeId]
    );
    enseignantIds.set(enseignant.id, copie.rows[0].id);
  }

  const surveillants = await client.query(
    `SELECT titre, nom, contact
     FROM surveillants
     WHERE annee_id = $1
     ORDER BY id`,
    [anneePrecedenteId]
  );
  for (const surveillant of surveillants.rows) {
    await client.query(
      `INSERT INTO surveillants (titre, nom, contact, annee_id)
       VALUES ($1, $2, $3, $4)`,
      [surveillant.titre, surveillant.nom, surveillant.contact, anneeId]
    );
  }

  const matieres = await client.query(
    `SELECT id, intitule, niveau, parcours, groupe, mode_evaluation, semestre
     FROM matieres
     WHERE annee_id = $1
     ORDER BY id`,
    [anneePrecedenteId]
  );
  const matiereIds = new Map();
  for (const matiere of matieres.rows) {
    const copie = await client.query(
      `INSERT INTO matieres
         (intitule, niveau, parcours, groupe, mode_evaluation, semestre, annee_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [
        matiere.intitule,
        matiere.niveau,
        matiere.parcours,
        matiere.groupe,
        matiere.mode_evaluation,
        matiere.semestre,
        anneeId,
      ]
    );
    matiereIds.set(matiere.id, copie.rows[0].id);
  }

  const classesMatieres = await client.query(
    `SELECT mc.matiere_id, c.niveau, c.parcours, c.groupe
     FROM matiere_classes mc
     JOIN matieres m ON m.id = mc.matiere_id
     JOIN classes c ON c.id = mc.classe_id
     WHERE m.annee_id = $1`,
    [anneePrecedenteId]
  );
  for (const relation of classesMatieres.rows) {
    const matiereId = matiereIds.get(relation.matiere_id);
    const classeId = classeIds.get(`${relation.niveau}|${relation.parcours}|${relation.groupe}`);
    if (matiereId && classeId) {
      await client.query(
        'INSERT INTO matiere_classes (matiere_id, classe_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [matiereId, classeId]
      );
    }
  }

  const affectations = await client.query(
    `SELECT em.enseignant_id, em.matiere_id
     FROM enseignant_matieres em
     JOIN enseignants e ON e.id = em.enseignant_id
     JOIN matieres m ON m.id = em.matiere_id
     WHERE e.annee_id = $1 AND m.annee_id = $1`,
    [anneePrecedenteId]
  );
  for (const affectation of affectations.rows) {
    const enseignantId = enseignantIds.get(affectation.enseignant_id);
    const matiereId = matiereIds.get(affectation.matiere_id);
    if (enseignantId && matiereId) {
      await client.query(
        'INSERT INTO enseignant_matieres (enseignant_id, matiere_id) VALUES ($1, $2)',
        [enseignantId, matiereId]
      );
    }
  }

  return {
    classes: classes.rows.length,
    enseignants: enseignants.rowCount,
    matieres: matieres.rowCount,
    surveillants: surveillants.rowCount,
  };
}

function echec(e, res) {
  console.error(e);
  if (e.constraint === 'decharges_immutables') {
    return res.status(409).json({
      erreur: 'La base doit appliquer 20261202_suppression_annee_donnees.sql avant la suppression des décharges liées.',
    });
  }
  if (e.code === '23505') return res.status(409).json({ erreur: 'Cette année existe déjà.' });
  if (e.code === '23503') {
    return res.status(409).json({ erreur: 'Impossible de supprimer toutes les données liées à cette année.' });
  }
  res.status(500).json({ erreur: 'Erreur serveur.' });
}

// Liste des années avec leurs sessions (la plus récente en premier)
router.get('/', async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT a.id, a.libelle,
              to_char(a.date_debut, 'YYYY-MM-DD') AS date_debut,
              to_char(a.date_fin, 'YYYY-MM-DD') AS date_fin,
              COALESCE(json_agg(json_build_object('id', s.id, 'type', s.type, 'semestre', s.semestre)
                                ORDER BY s.semestre, s.type) FILTER (WHERE s.id IS NOT NULL), '[]') AS sessions,
              COALESCE((
                SELECT json_agg(json_build_object('id', m.id, 'intitule', m.intitule, 'semestre', m.semestre)
                                ORDER BY m.semestre NULLS LAST, m.intitule)
                FROM matieres m
                WHERE m.annee_id = a.id
              ), '[]'::json) AS matieres
       FROM annees_universitaires a
       LEFT JOIN sessions s ON s.annee_id = a.id
       GROUP BY a.id
       ORDER BY a.date_debut DESC`
    );
    res.json(r.rows);
  } catch (e) {
    echec(e, res);
  }
});

// Crée une année et ses 4 sessions
router.post('/', async (req, res) => {
  const libelle = String(req.body?.libelle || '').trim();
  const { date_debut, date_fin } = req.body || {};
  if (!libelle) return res.status(400).json({ erreur: 'Le libellé est obligatoire (ex : 2025-2026).' });
  if (!date_debut || !date_fin) return res.status(400).json({ erreur: 'Les deux dates sont obligatoires.' });
  if (date_fin <= date_debut) return res.status(400).json({ erreur: 'La date de fin doit être après la date de début.' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const a = await client.query(
      'INSERT INTO annees_universitaires (libelle, date_debut, date_fin) VALUES ($1, $2::date, $3::date) RETURNING id',
      [libelle, date_debut, date_fin]
    );
    for (const s of SESSIONS) {
      await client.query('INSERT INTO sessions (annee_id, type, semestre) VALUES ($1, $2, $3)', [
        a.rows[0].id,
        s.type,
        s.semestre,
      ]);
    }
    const reprise = await reprendreReferentiels(client, a.rows[0].id, date_debut);
    await client.query('COMMIT');
    res.status(201).json({ id: a.rows[0].id, reprise });
  } catch (e) {
    await client.query('ROLLBACK');
    echec(e, res);
  } finally {
    client.release();
  }
});

// Modifie le libellé et les dates d'une année
router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const libelle = String(req.body?.libelle || '').trim();
  const { date_debut, date_fin } = req.body || {};
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ erreur: 'Identifiant invalide.' });
  if (!libelle) return res.status(400).json({ erreur: 'Le libellé est obligatoire (ex : 2025-2026).' });
  if (!date_debut || !date_fin) return res.status(400).json({ erreur: 'Les deux dates sont obligatoires.' });
  if (date_fin <= date_debut) return res.status(400).json({ erreur: 'La date de fin doit être après la date de début.' });

  try {
    const r = await pool.query(
      `UPDATE annees_universitaires
       SET libelle = $1, date_debut = $2::date, date_fin = $3::date
       WHERE id = $4
       RETURNING id`,
      [libelle, date_debut, date_fin, id]
    );
    if (!r.rowCount) return res.status(404).json({ erreur: 'Introuvable.' });
    res.json({ ok: true });
  } catch (e) {
    echec(e, res);
  }
});

// Supprime une année et toutes les données qui lui sont rattachées.
router.delete('/:id', async (req, res) => {
  const anneeId = Number(req.params.id);
  if (!Number.isSafeInteger(anneeId) || anneeId <= 0) {
    return res.status(400).json({ erreur: 'Identifiant d’année invalide.' });
  }
  if (req.body?.supprimer_donnees !== true) {
    return res.status(400).json({
      erreur: 'Confirme la suppression de l’année et de toutes ses données.',
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const annee = await client.query(
      'SELECT id FROM annees_universitaires WHERE id = $1 FOR UPDATE',
      [anneeId]
    );
    if (!annee.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ erreur: 'Introuvable.' });
    }

    await client.query("SELECT set_config('app.allow_year_data_deletion', 'on', true)");

    const donnees = await client.query(
      `SELECT
         COALESCE((SELECT array_agg(id) FROM sessions WHERE annee_id = $1), ARRAY[]::int[]) AS sessions,
         COALESCE((SELECT array_agg(id) FROM classes WHERE annee_id = $1), ARRAY[]::int[]) AS classes,
         COALESCE((SELECT array_agg(id) FROM salles WHERE annee_id = $1), ARRAY[]::int[]) AS salles,
         COALESCE((SELECT array_agg(id) FROM edt WHERE annee_id = $1), ARRAY[]::int[]) AS edts,
         COALESCE((SELECT array_agg(id) FROM matieres WHERE annee_id = $1), ARRAY[]::int[]) AS matieres,
         COALESCE((SELECT array_agg(id) FROM enseignants WHERE annee_id = $1), ARRAY[]::int[]) AS enseignants,
         COALESCE((SELECT array_agg(id) FROM surveillants WHERE annee_id = $1), ARRAY[]::int[]) AS surveillants,
         COALESCE((SELECT array_agg(id) FROM etudiants WHERE annee_id = $1), ARRAY[]::int[]) AS etudiants`,
      [anneeId]
    );
    const {
      sessions,
      classes,
      salles,
      edts,
      matieres,
      enseignants,
    } = donnees.rows[0];
    const examens = await client.query(
      `SELECT id
       FROM examens
       WHERE session_id = ANY($1::int[])
          OR classe_id = ANY($2::int[])
          OR salle_id = ANY($3::int[])
          OR edt_id = ANY($4::int[])
          OR matiere_id = ANY($5::int[])
          OR enseignant_id = ANY($6::int[])`,
      [sessions, classes, salles, edts, matieres, enseignants]
    );
    const examenIds = examens.rows.map(({ id }) => id);

    await client.query(
      `DELETE FROM decharge_corrections
       WHERE examen_id = ANY($1::int[])
          OR decharge_id IN (SELECT id FROM decharges WHERE examen_id = ANY($1::int[]))`,
      [examenIds]
    );
    await client.query('DELETE FROM decharge_retours WHERE examen_id = ANY($1::int[])', [examenIds]);
    await client.query('DELETE FROM decharges WHERE examen_id = ANY($1::int[])', [examenIds]);
    await client.query('DELETE FROM examens WHERE id = ANY($1::int[])', [examenIds]);
    await client.query(
      `DELETE FROM affectations
       WHERE classe_id = ANY($1::int[]) OR salle_id = ANY($2::int[])`,
      [classes, salles]
    );
    await client.query('DELETE FROM etudiants WHERE annee_id = $1', [anneeId]);
    await client.query('DELETE FROM classes WHERE annee_id = $1', [anneeId]);
    await client.query('DELETE FROM salles WHERE annee_id = $1', [anneeId]);
    await client.query('DELETE FROM matieres WHERE annee_id = $1', [anneeId]);
    await client.query('DELETE FROM enseignants WHERE annee_id = $1', [anneeId]);
    await client.query('DELETE FROM surveillants WHERE annee_id = $1', [anneeId]);
    await client.query('DELETE FROM edt WHERE annee_id = $1', [anneeId]);
    await client.query('DELETE FROM sessions WHERE annee_id = $1', [anneeId]);
    await client.query('DELETE FROM annees_universitaires WHERE id = $1', [anneeId]);

    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (e) {
    await client.query('ROLLBACK');
    echec(e, res);
  } finally {
    client.release();
  }
});

module.exports = router;