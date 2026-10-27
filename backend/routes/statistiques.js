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
    const [resume, examensParMois, examensParNiveau, presencesParNiveau, presencesParMethode] =
      await Promise.all([
        pool.query(
          `SELECT
             (SELECT COUNT(*)::int FROM classes c WHERE c.annee_id = $1) AS classes,
             (SELECT COUNT(*)::int FROM etudiants e WHERE e.annee_id = $1) AS etudiants,
             (SELECT COUNT(*)::int FROM etudiants e WHERE e.annee_id = $1 AND e.enrole) AS enroles,
             (SELECT COUNT(*)::int
              FROM examens x JOIN sessions s ON s.id = x.session_id
              WHERE s.annee_id = $1) AS examens,
             (SELECT COUNT(*)::int
              FROM salles sa WHERE sa.annee_id = $1) AS salles,
             (SELECT COUNT(*)::int
              FROM presences p
              JOIN examens x ON x.id = p.examen_id
              JOIN sessions s ON s.id = x.session_id
              WHERE s.annee_id = $1
                AND p.type_epreuve = 'normale'
                AND p.present
                AND x.date_examen + x.heure_fin <= NOW()) AS presents,
             (SELECT COUNT(*)::int
              FROM presences p
              JOIN examens x ON x.id = p.examen_id
              JOIN sessions s ON s.id = x.session_id
              WHERE s.annee_id = $1
                AND p.type_epreuve = 'normale'
                AND NOT p.present
                AND x.date_examen + x.heure_fin <= NOW()) AS absents,
             (SELECT COALESCE(SUM(
                (SELECT COUNT(*) FROM etudiants e WHERE e.classe_id = x.classe_id)
              ), 0)::int
              FROM examens x
              JOIN sessions s ON s.id = x.session_id
              WHERE s.annee_id = $1
                AND x.date_examen + x.heure_fin <= NOW()) AS effectif_examens_termines`,
          [anneeId]
        ),
        pool.query(
          `SELECT to_char(date_trunc('month', x.date_examen), 'YYYY-MM') AS mois,
                  COUNT(*)::int AS nombre
           FROM examens x
           JOIN sessions s ON s.id = x.session_id
           WHERE s.annee_id = $1
           GROUP BY date_trunc('month', x.date_examen)
           ORDER BY date_trunc('month', x.date_examen)`,
          [anneeId]
        ),
        pool.query(
          `SELECT c.niveau, COUNT(*)::int AS nombre
           FROM examens x
           JOIN sessions s ON s.id = x.session_id
           JOIN classes c ON c.id = x.classe_id
           WHERE s.annee_id = $1
           GROUP BY c.niveau
           ORDER BY c.niveau`,
          [anneeId]
        ),
        pool.query(
          `SELECT c.niveau,
                  COUNT(*)::int AS effectif,
                  COUNT(*) FILTER (WHERE p.present)::int AS presents
           FROM examens x
           JOIN sessions s ON s.id = x.session_id
           JOIN classes c ON c.id = x.classe_id
           JOIN etudiants e ON e.classe_id = c.id
           LEFT JOIN presences p
             ON p.examen_id = x.id
            AND p.etudiant_id = e.id
            AND p.type_epreuve = 'normale'
            AND p.present
           WHERE s.annee_id = $1
             AND x.date_examen + x.heure_fin <= NOW()
           GROUP BY c.niveau
           ORDER BY c.niveau`,
          [anneeId]
        ),
        pool.query(
          `SELECT p.methode, COUNT(*)::int AS nombre
           FROM presences p
           JOIN examens x ON x.id = p.examen_id
           JOIN sessions s ON s.id = x.session_id
           WHERE s.annee_id = $1
             AND p.type_epreuve = 'normale'
             AND p.present
             AND x.date_examen + x.heure_fin <= NOW()
           GROUP BY p.methode
           ORDER BY p.methode`,
          [anneeId]
        ),
      ]);

    res.json({
      resume: resume.rows[0],
      examensParMois: examensParMois.rows,
      examensParNiveau: examensParNiveau.rows,
      presencesParNiveau: presencesParNiveau.rows,
      presencesParMethode: presencesParMethode.rows,
    });
  } catch (erreur) {
    console.error('Erreur lors du chargement des statistiques.', erreur);
    res.status(500).json({ erreur: 'Impossible de charger les statistiques.' });
  }
});

module.exports = router;
