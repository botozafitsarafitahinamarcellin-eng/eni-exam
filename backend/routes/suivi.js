const router = require('express').Router();
const pool = require('../config/db');
const { verifierToken, exigerRole } = require('../middlewares/auth');

router.use(verifierToken, exigerRole('admin', 'scolarite'));

router.get('/', async (req, res) => {
  const anneeId = Number(req.query.annee_id);
  if (!Number.isInteger(anneeId) || anneeId < 1) {
    return res.status(400).json({ erreur: 'Année universitaire invalide.' });
  }

  try {
    const { rows } = await pool.query(
      `SELECT x.id,
              x.session_id,
              se.semestre,
              se.type AS type_session,
              to_char(x.date_examen, 'YYYY-MM-DD') AS date_examen,
              to_char(x.heure_debut, 'HH24:MI') AS heure_debut,
              to_char(x.heure_fin, 'HH24:MI') AS heure_fin,
              x.matiere_id,
              m.intitule AS matiere,
              m.mode_evaluation,
              c.niveau,
              c.parcours,
              c.groupe,
              s.nom AS salle,
              en.nom AS enseignant,
              x.correction,
              x.depouillement,
              x.transcription,
              x.affichage,
              CASE
                WHEN x.date_examen + x.heure_debut > NOW() THEN 'a_venir'
                WHEN NOW() <= x.date_examen + x.heure_fin THEN 'en_cours'
                WHEN NOW() < x.date_examen + x.heure_fin + INTERVAL '20 minutes' THEN 'cloture'
                ELSE 'terminee'
              END AS phase,
              (SELECT COUNT(*)::int
               FROM etudiants e
               WHERE e.classe_id = x.classe_id) AS effectif,
              (SELECT COUNT(*)::int
               FROM presences p
               WHERE p.examen_id = x.id
                 AND p.type_epreuve = 'normale'
                 AND p.present) AS presents,
              (SELECT COUNT(*)::int
               FROM presences p
               WHERE p.examen_id = x.id
                 AND p.type_epreuve = 'normale') AS pointages,
              (SELECT COUNT(*)::int
               FROM notes n
               WHERE n.examen_id = x.id
                 AND n.type_epreuve = 'normale') AS notes_normales,
              (SELECT COUNT(*)::int
               FROM notes n
               WHERE n.examen_id = x.id
                 AND n.type_epreuve = 'rattrapage') AS notes_rattrapage,
              (SELECT COUNT(*)::int
               FROM notes n
               WHERE n.examen_id = x.id
                 AND n.type_epreuve = 'projet') AS notes_projet,
              (SELECT COUNT(DISTINCT asv.surveillant_id)::int
               FROM affectations a
               JOIN affectation_surveillants asv ON asv.affectation_id = a.id
               WHERE a.classe_id = x.classe_id) AS surveillants,
              (SELECT COUNT(*)::int FROM decharges d
               WHERE d.examen_id = x.id
                 AND d.unite = 'enveloppes'
                 AND NOT EXISTS (
                   SELECT 1 FROM decharge_retours r
                   WHERE r.examen_id = d.examen_id
                     AND r.ordre_retourne = d.ordre
                     AND r.unite = 'enveloppes'
                     AND r.resolue_le IS NULL
                 )) AS etapes_signees,
              (SELECT COUNT(*)::int
               FROM decharges d
               WHERE d.examen_id = x.id
                 AND d.unite = 'enveloppes'
                 AND d.copies_comptees <> d.copies_attendues)
               + (SELECT COUNT(*)::int FROM decharge_retours r
                 WHERE r.examen_id = x.id
                   AND r.unite = 'enveloppes'
                   AND r.resolue_le IS NULL) AS ecarts_copies,
              COALESCE((
                SELECT json_agg(
                  json_build_object(
                    'ordre', courante.ordre,
                    'etape', courante.etape,
                    'copies_attendues', courante.copies_attendues,
                    'copies_comptees', courante.copies_comptees,
                    'signature', courante.signature,
                    'signe_le', courante.signe_le,
                    'signataire', CASE
                      WHEN courante.etape = 'depot'
                        THEN NULLIF(concat_ws(' ', sv.titre, sv.nom), '')
                      ELSE NULLIF(concat_ws(' ', responsable.titre, responsable.nom), '')
                    END
                  )
                  ORDER BY courante.ordre
                )
                FROM (
                  SELECT DISTINCT ON (versions.ordre)
                    versions.ordre,
                    versions.etape,
                    versions.surveillant_id,
                    versions.enseignant_id,
                    versions.copies_attendues,
                    versions.copies_comptees,
                    versions.signature,
                    versions.signe_le
                  FROM (
                    SELECT d.examen_id, d.ordre, d.etape, d.surveillant_id, d.enseignant_id,
                           d.copies_attendues, d.copies_comptees, d.signature, d.signe_le, 1 AS version
                    FROM decharges d
                    WHERE d.examen_id = x.id AND d.unite = 'enveloppes'
                    UNION ALL
                    SELECT c.examen_id, c.ordre, c.etape, c.surveillant_id, c.enseignant_id,
                           c.copies_attendues, c.copies_comptees, c.signature, c.signe_le, c.version
                    FROM decharge_corrections c
                    WHERE c.examen_id = x.id AND c.unite = 'enveloppes'
                  ) versions
                  ORDER BY versions.ordre, versions.version DESC
                ) courante
                LEFT JOIN surveillants sv ON sv.id = courante.surveillant_id
                LEFT JOIN enseignants responsable ON responsable.id = courante.enseignant_id
              ), '[]'::json) AS decharge_etapes,
              EXISTS (
                SELECT 1 FROM decharge_retours r
                WHERE r.examen_id = x.id AND r.unite = 'enveloppes' AND r.resolue_le IS NULL
              ) AS decharge_retour_active,
              COALESCE((
                SELECT r.ordre_retourne
                FROM decharge_retours r
                WHERE r.examen_id = x.id AND r.unite = 'enveloppes' AND r.resolue_le IS NULL
                ORDER BY r.demande_le DESC
                LIMIT 1
              ), 0) AS decharge_retour_ordre
       FROM examens x
       JOIN sessions se ON se.id = x.session_id
       JOIN matieres m ON m.id = x.matiere_id
       JOIN classes c ON c.id = x.classe_id
       JOIN salles s ON s.id = x.salle_id
       JOIN enseignants en ON en.id = x.enseignant_id
       WHERE se.annee_id = $1
       ORDER BY x.date_examen DESC, x.heure_debut DESC`,
      [anneeId]
    );
    return res.json(rows);
  } catch (erreur) {
    console.error('Erreur lors du chargement du suivi de scolarité.', erreur);
    return res.status(500).json({ erreur: 'Impossible de charger le suivi.' });
  }
});

module.exports = router;
