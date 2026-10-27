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

function echec(e, res) {
  console.error(e);
  if (e.constraint === 'decharges_immutables') {
    return res.status(409).json({
      erreur: 'Les décharges sont conservées et ne peuvent pas être supprimées.',
    });
  }
  if (e.code === '23505') return res.status(409).json({ erreur: 'Cette année existe déjà.' });
  if (e.code === '23503') {
    return res.status(409).json({ erreur: 'Impossible : des examens utilisent cette année.' });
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
    await client.query('COMMIT');
    res.status(201).json({ id: a.rows[0].id });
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

// Supprime une année et ses sessions (refusé si des examens les utilisent)
router.delete('/:id', async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM sessions WHERE annee_id = $1', [req.params.id]);
    const r = await client.query('DELETE FROM annees_universitaires WHERE id = $1', [req.params.id]);
    if (!r.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ erreur: 'Introuvable.' });
    }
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