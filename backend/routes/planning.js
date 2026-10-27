const express = require('express');
const pool = require('../config/db');
const Examen = require('../models/Examen');

const router = express.Router();

const NOMS = { normale: 'Normale', rattrapage: 'Rattrapage' };
const PREMIER_SEMESTRE = { L1: 1, L2: 3, L3: 5, M1: 7, M2: 9 };

const entier = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

function dateIsoValide(valeur) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valeur || '')) return false;
  const [annee, mois, jour] = valeur.split('-').map(Number);
  const date = new Date(Date.UTC(annee, mois - 1, jour));
  return date.toISOString().slice(0, 10) === valeur;
}

function ajouterJoursIso(valeur, jours) {
  const [annee, mois, jour] = valeur.split('-').map(Number);
  return new Date(Date.UTC(annee, mois - 1, jour + jours)).toISOString().slice(0, 10);
}

function echec(e, res) {
  console.error(e);
  if (e.constraint === 'decharges_immutables') {
    return res.status(409).json({
      erreur: 'Les décharges sont conservées et ne peuvent pas être supprimées.',
    });
  }
  if (e.code === '23505') {
    return res.status(409).json({ erreur: 'Ce nom d’EDT existe déjà dans cette année.' });
  }
  if (e.code === '23503') {
    return res.status(409).json({
      erreur: 'Impossible : des présences ou des décharges existent pour un examen de cet EDT.',
    });
  }
  res.status(500).json({ erreur: 'Erreur serveur.' });
}

// Un EDT avec sa session, son nombre d'examens et sa période
const SELECT_EDT = `
  SELECT e.id, e.annee_id, e.nom, e.session_id, s.type, s.semestre,
         NULLIF(regexp_replace(s.semestre, '[^0-9]', '', 'g'), '')::smallint AS semestre_num,
    to_char(e.date_debut, 'YYYY-MM-DD') AS date_debut,
    to_char(e.date_debut + (e.nb_semaines * 7 - 1), 'YYYY-MM-DD') AS date_fin,
    e.nb_semaines,
         e.cree_le, e.modifie_le,
         (SELECT COUNT(*)::int FROM examens x WHERE x.edt_id = e.id) AS nb_examens
  FROM edt e
  JOIN sessions s ON s.id = e.session_id`;

async function trouverEdt(id) {
  const r = await pool.query(`${SELECT_EDT} WHERE e.id = $1`, [id]);
  return r.rows[0];
}

const toucher = (edtId) => pool.query('UPDATE edt SET modifie_le = now() WHERE id = $1', [edtId]);

// Vérifie la demande et complète ce que le serveur sait déjà :
// la session (celle de l'EDT), la salle (selon la classe) et l'enseignant (selon la matière)
async function preparer(corps, edt, ignorerId) {
  const classeId = entier(corps?.classe_id);
  const matiereId = entier(corps?.matiere_id);
  const { date_examen, heure_debut, heure_fin } = corps || {};

  if (!classeId || !matiereId) return { statut: 400, erreur: 'Choisis la classe et la matière.' };
  if (!date_examen || !heure_debut || !heure_fin) return { statut: 400, erreur: 'Indique la date et les heures.' };
  if (!dateIsoValide(date_examen)) return { statut: 400, erreur: 'La date de l’examen est invalide.' };
  if (date_examen < edt.date_debut || date_examen > edt.date_fin) {
    return { statut: 400, erreur: `Choisis une date entre le ${edt.date_debut} et le ${edt.date_fin}.` };
  }
  if (heure_fin <= heure_debut) return { statut: 400, erreur: 'L’heure de fin doit être après l’heure de début.' };

  const c = (await pool.query('SELECT id, annee_id, niveau, parcours, groupe FROM classes WHERE id = $1', [classeId])).rows[0];
  if (!c) return { statut: 404, erreur: 'Classe introuvable.' };
  if (c.annee_id !== edt.annee_id) return { statut: 400, erreur: 'Cette classe n’est pas dans l’année de cet EDT.' };
  const semestreAttendu = PREMIER_SEMESTRE[c.niveau] + edt.semestre_num - 1;

  const m = await pool.query(
    `SELECT m.id
     FROM matieres m
     JOIN matiere_classes mc ON mc.matiere_id = m.id
     WHERE m.id = $1 AND m.annee_id = $2 AND mc.classe_id = $3
       AND (m.semestre IS NULL OR m.semestre = $4)`,
    [matiereId, c.annee_id, classeId, semestreAttendu]
  );
  if (!m.rowCount) return { statut: 400, erreur: 'Cette matière n’est pas enseignée à cette classe.' };

  // salle et surveillants : ceux de la répartition de la classe
  const ctx = await Examen.contexteClasse(classeId);
  if (!ctx) {
    return { statut: 400, erreur: 'Cette classe n’a pas encore de salle. Va dans « Affectation » et lance la répartition.' };
  }

  // enseignant : celui qui donne la matière
  const enseignants = await Examen.correcteurs(matiereId);
  if (!enseignants.length) {
    return { statut: 400, erreur: 'Aucun enseignant n’est lié à cette matière. Ajoute-le dans « Enseignants ».' };
  }
  let enseignantId = entier(corps.enseignant_id);
  if (enseignantId) {
    if (!enseignants.includes(enseignantId)) return { statut: 400, erreur: 'Cet enseignant ne donne pas cette matière.' };
  } else {
    enseignantId = enseignants[0];
  }

  // conflits avec les examens déjà planifiés (tous les EDT)
   const tous = await Examen.conflits({
    date: date_examen,
    debut: heure_debut,
    fin: heure_fin,
    salle_id: ctx.salle_id,
    enseignant_id: enseignantId,
    classe_id: classeId,
    surveillants: ctx.surveillants,
    ignorerId: ignorerId || null,
    
  });

    // plusieurs classes de niveaux différents partagent une salle : la salle n'est pas un conflit,
  // et des surveillants communs à une même salle non plus
  const conflits = tous.filter((x) => x.enseignant || x.classe || (x.surveillant && !x.salle));
  if (conflits.length) {
    const lignes = conflits.map((x) => {
      const raisons = [];
    
      if (x.enseignant) raisons.push('l’enseignant a déjà un examen');
      if (x.classe) raisons.push('la classe a déjà un examen');
      if (x.surveillant) raisons.push('un surveillant est déjà pris');
      return `${x.matiere} (${x.niveau} ${x.parcours} ${x.groupe}, ${x.heure_debut}-${x.heure_fin}) : ${raisons.join(', ')}.`;
    });
    return { statut: 409, erreur: `Conflit d’horaire. ${lignes.join(' ')}` };
  }

  return {
    donnees: {
      edt_id: edt.id,
      session_id: edt.session_id,
      date_examen,
      heure_debut,
      heure_fin,
      matiere_id: matiereId,
      classe_id: classeId,
      salle_id: ctx.salle_id,
      enseignant_id: enseignantId,
    },
    surveillants: ctx.surveillants,
  };
}

// ---------- Ce qu'il faut pour remplir la fenêtre d'ajout ----------
router.get('/options', async (req, res) => {
  const anneeId = entier(req.query.annee_id);
  if (!anneeId) return res.status(400).json({ erreur: 'Choisis une année universitaire.' });
  try {
    const classes = (
      await pool.query(
        `SELECT c.id, c.niveau, c.parcours, c.groupe,
                (SELECT COUNT(*)::int FROM etudiants e WHERE e.classe_id = c.id) AS effectif,
                s.id AS salle_id, s.nom AS salle, s.capacite
         FROM classes c
         LEFT JOIN affectations a ON a.classe_id = c.id
         LEFT JOIN salles s ON s.id = a.salle_id
         WHERE c.annee_id = $1
         ORDER BY c.niveau, c.parcours, c.groupe`,
        [anneeId]
      )
    ).rows;

    const matieres = (
      await pool.query(
        `SELECT m.id, m.intitule, m.semestre, m.mode_evaluation,
                COALESCE((SELECT json_agg(mc.classe_id)
                          FROM matiere_classes mc WHERE mc.matiere_id = m.id), '[]'::json) AS classes,
                COALESCE((SELECT json_agg(json_build_object('id', en.id, 'nom', en.nom) ORDER BY en.nom)
                          FROM enseignant_matieres em
                          JOIN enseignants en ON en.id = em.enseignant_id
                          WHERE em.matiere_id = m.id), '[]'::json) AS enseignants
         FROM matieres m
         WHERE m.annee_id = $1
         ORDER BY m.intitule`,
        [anneeId]
      )
    ).rows;

    res.json({ classes, matieres });
  } catch (e) {
    echec(e, res);
  }
});

// ---------- Historique des EDT ----------
router.get('/edts', async (req, res) => {
  const anneeId = entier(req.query.annee_id);
  if (!anneeId) return res.status(400).json({ erreur: 'Choisis une année universitaire.' });
  try {
    const r = await pool.query(`${SELECT_EDT} WHERE e.annee_id = $1 ORDER BY e.modifie_le DESC`, [anneeId]);
    res.json(r.rows);
  } catch (e) {
    echec(e, res);
  }
});

// Nouvel EDT : un nom + une session
router.post('/edts', async (req, res) => {
  try {
    const anneeId = entier(req.body?.annee_id);
    const sessionId = entier(req.body?.session_id);
    const dateDebut = req.body?.date_debut;
    const nbSemaines = Number(req.body?.nb_semaines);
    if (!anneeId || !sessionId) return res.status(400).json({ erreur: 'Choisis l’année et la session.' });
    if (!dateIsoValide(dateDebut) || !Number.isInteger(nbSemaines) || nbSemaines < 1) {
      return res.status(400).json({ erreur: 'Indique une date de début valide et une durée d’au moins une semaine.' });
    }

    const s = await pool.query(
      `SELECT s.type, s.semestre,
              to_char(a.date_debut, 'YYYY-MM-DD') AS annee_debut,
              to_char(a.date_fin, 'YYYY-MM-DD') AS annee_fin
       FROM sessions s
       JOIN annees_universitaires a ON a.id = s.annee_id
       WHERE s.id = $1 AND s.annee_id = $2`,
      [sessionId, anneeId]
    );
    if (!s.rowCount) return res.status(400).json({ erreur: 'Cette session n’appartient pas à cette année.' });
    const dateFin = ajouterJoursIso(dateDebut, nbSemaines * 7 - 1);
    if (dateDebut < s.rows[0].annee_debut || dateFin > s.rows[0].annee_fin) {
      return res.status(400).json({ erreur: 'La période de l’EDT doit rester dans l’année universitaire choisie.' });
    }

    let nom = String(req.body?.nom || '').trim();
    if (!nom) nom = `EDT ${NOMS[s.rows[0].type] || s.rows[0].type} ${s.rows[0].semestre}`;

    const r = await pool.query(
      'INSERT INTO edt (annee_id, session_id, nom, date_debut, nb_semaines) VALUES ($1, $2, $3, $4::date, $5) RETURNING id',
      [
      anneeId,
      sessionId,
      nom,
        dateDebut,
        nbSemaines,
      ]
    );
    res.status(201).json(await trouverEdt(r.rows[0].id));
  } catch (e) {
    echec(e, res);
  }
});

// Modifier le nom et/ou la date de début d'un EDT
router.put('/edts/:id', async (req, res) => {
  try {
    const id = entier(req.params.id);
    const nom = String(req.body?.nom || '').trim();
    if (!nom) return res.status(400).json({ erreur: 'Le nom est obligatoire.' });
    const dateDebut = req.body?.date_debut;
    if (dateDebut !== undefined && !dateIsoValide(dateDebut)) {
      return res.status(400).json({ erreur: 'La date de début est invalide.' });
    }

    if (!id) return res.status(400).json({ erreur: 'EDT invalide.' });
    if (dateDebut !== undefined) {
      const periode = await pool.query(
        `SELECT e.nb_semaines,
                to_char(a.date_debut, 'YYYY-MM-DD') AS annee_debut,
                to_char(a.date_fin, 'YYYY-MM-DD') AS annee_fin
         FROM edt e
         JOIN annees_universitaires a ON a.id = e.annee_id
         WHERE e.id = $1`,
        [id]
      );
      if (!periode.rowCount) return res.status(404).json({ erreur: 'EDT introuvable.' });
      const { nb_semaines: nbSemaines, annee_debut: anneeDebut, annee_fin: anneeFin } = periode.rows[0];
      const dateFin = ajouterJoursIso(dateDebut, nbSemaines * 7 - 1);
      if (dateDebut < anneeDebut || dateFin > anneeFin) {
        return res.status(400).json({ erreur: 'La période de l’EDT doit rester dans l’année universitaire.' });
      }
      const examensHorsPeriode = await pool.query(
        'SELECT COUNT(*)::int AS total FROM examens WHERE edt_id = $1 AND (date_examen < $2::date OR date_examen > $3::date)',
        [id, dateDebut, dateFin]
      );
      if (examensHorsPeriode.rows[0].total) {
        return res.status(400).json({ erreur: 'La nouvelle période exclurait un ou plusieurs examens existants.' });
      }
    }

    const r = dateDebut === undefined
      ? await pool.query('UPDATE edt SET nom = $1, modifie_le = now() WHERE id = $2', [nom, id])
      : await pool.query('UPDATE edt SET nom = $1, date_debut = $2::date, modifie_le = now() WHERE id = $3', [nom, dateDebut, id]);
    if (!r.rowCount) return res.status(404).json({ erreur: 'EDT introuvable.' });
    res.json({ ok: true });
  } catch (e) {
    echec(e, res);
  }
});

// Supprimer un EDT et ses examens
router.delete('/edts/:id', async (req, res) => {
  const id = entier(req.params.id);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM examens WHERE edt_id = $1', [id]);
    const r = await client.query('DELETE FROM edt WHERE id = $1', [id]);
    if (!r.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ erreur: 'EDT introuvable.' });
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

// Les examens d'un EDT
router.get('/edts/:id/examens', async (req, res) => {
  try {
    const edt = await trouverEdt(entier(req.params.id));
    if (!edt) return res.status(404).json({ erreur: 'EDT introuvable.' });
    const r = await pool.query(
      `SELECT x.id, x.session_id, se.semestre, se.type AS type_session,
              to_char(x.date_examen, 'YYYY-MM-DD') AS date_examen,
              to_char(x.heure_debut, 'HH24:MI') AS heure_debut,
              to_char(x.heure_fin, 'HH24:MI') AS heure_fin,
              x.matiere_id, m.intitule AS matiere,
              x.classe_id, c.niveau, c.parcours, c.groupe,
              x.salle_id, s.nom AS salle,
              x.enseignant_id, en.titre AS enseignant_titre, en.nom AS enseignant,
              COALESCE((
                SELECT json_agg(json_build_object('id', sv.id, 'titre', sv.titre, 'nom', sv.nom) ORDER BY sv.id)
                FROM salle_surveillants ss
                JOIN surveillants sv ON sv.id = ss.surveillant_id
                WHERE ss.salle_id = x.salle_id
              ), '[]'::json) AS surveillants
       FROM examens x
       JOIN matieres m ON m.id = x.matiere_id
       JOIN classes c ON c.id = x.classe_id
       JOIN salles s ON s.id = x.salle_id
       JOIN enseignants en ON en.id = x.enseignant_id
      JOIN sessions se ON se.id = x.session_id
      WHERE x.edt_id = $1 AND x.session_id = $2
       ORDER BY x.date_examen, x.heure_debut, c.niveau, c.parcours, c.groupe`,
          [edt.id, edt.session_id]
    );
    res.json({ edt, examens: r.rows });
  } catch (e) {
    echec(e, res);
  }
});

// ---------- Ajouter des examens à un EDT (une ou plusieurs classes au même horaire) ----------
router.post('/edts/:id/examens/lot', async (req, res) => {
  try {
    const edt = await trouverEdt(entier(req.params.id));
    if (!edt) return res.status(404).json({ erreur: 'EDT introuvable.' });

    const { date_examen, heure_debut, heure_fin } = req.body || {};
    const lignes = Array.isArray(req.body?.lignes) ? req.body.lignes : [];
    if (!lignes.length) return res.status(400).json({ erreur: 'Ajoute au moins une classe.' });
    if (lignes.length > 30) return res.status(400).json({ erreur: 'Trop de classes à la fois (30 au maximum).' });

    // chaque classe est vérifiée comme un examen normal
    const prep = [];
    for (let i = 0; i < lignes.length; i++) {
      const p = await preparer({ ...lignes[i], date_examen, heure_debut, heure_fin }, edt, null);
      if (p.erreur) {
        const debut = lignes.length > 1 ? `Classe ${i + 1} : ` : '';
        return res.status(p.statut).json({ erreur: `${debut}${p.erreur}` });
      }
      prep.push(p);
    }

    // les classes ajoutées ensemble ne doivent pas se gêner entre elles
    for (let i = 0; i < prep.length; i++) {
      for (let j = i + 1; j < prep.length; j++) {
        const a = prep[i];
        const b = prep[j];
        const raisons = [];
        if (a.donnees.salle_id === b.donnees.salle_id) raisons.push('la même salle');
        if (
          a.donnees.enseignant_id === b.donnees.enseignant_id &&
          a.donnees.matiere_id !== b.donnees.matiere_id
        ) {
          raisons.push('le même enseignant');
        }
        if (a.donnees.classe_id === b.donnees.classe_id) raisons.push('la même classe');
        if (a.surveillants.some((id) => b.surveillants.includes(id))) raisons.push('un même surveillant');
        if (raisons.length) {
          return res.status(409).json({ erreur: `Les classes ${i + 1} et ${j + 1} utilisent ${raisons.join(', ')} au même moment.` });
        }
      }
    }

    // tout est ajouté, ou rien
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const ids = [];
      for (const p of prep) {
        const d = p.donnees;
        const r = await client.query(
          `INSERT INTO examens (edt_id, session_id, date_examen, heure_debut, heure_fin,
                                matiere_id, classe_id, salle_id, enseignant_id)
           VALUES ($1, $2, $3::date, $4::time, $5::time, $6, $7, $8, $9) RETURNING id`,
          [d.edt_id, d.session_id, d.date_examen, d.heure_debut, d.heure_fin, d.matiere_id, d.classe_id, d.salle_id, d.enseignant_id]
        );
        ids.push(r.rows[0].id);
      }
      await client.query('UPDATE edt SET modifie_le = now() WHERE id = $1', [edt.id]);
      await client.query('COMMIT');
      res.status(201).json({ ids });
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  } catch (e) {
    echec(e, res);
  }
});

// ---------- Modifier / supprimer un examen ----------
router.put('/examens/:id', async (req, res) => {
  try {
    const id = entier(req.params.id);
    const ex = await pool.query('SELECT edt_id FROM examens WHERE id = $1', [id]);
    if (!ex.rowCount) return res.status(404).json({ erreur: 'Examen introuvable.' });
    if (!ex.rows[0].edt_id) return res.status(400).json({ erreur: 'Cet examen n’appartient à aucun EDT.' });

    const edt = (
      await pool.query(
        `SELECT e.id, e.annee_id, e.session_id,
                NULLIF(regexp_replace(s.semestre, '[^0-9]', '', 'g'), '')::smallint AS semestre_num
         FROM edt e JOIN sessions s ON s.id = e.session_id
         WHERE e.id = $1`,
        [ex.rows[0].edt_id]
      )
    ).rows[0];
    const p = await preparer(req.body, edt, id);
    if (p.erreur) return res.status(p.statut).json({ erreur: p.erreur });

    const d = p.donnees;
    await pool.query(
      `UPDATE examens SET date_examen = $1::date, heure_debut = $2::time, heure_fin = $3::time,
              matiere_id = $4, classe_id = $5, salle_id = $6, enseignant_id = $7
       WHERE id = $8`,
      [d.date_examen, d.heure_debut, d.heure_fin, d.matiere_id, d.classe_id, d.salle_id, d.enseignant_id, id]
    );
    await toucher(edt.id);
    res.json({ ok: true });
  } catch (e) {
    echec(e, res);
  }
});

router.delete('/examens/:id', async (req, res) => {
  try {
    const id = entier(req.params.id);
    const ex = await pool.query('SELECT edt_id FROM examens WHERE id = $1', [id]);
    if (!ex.rowCount) return res.status(404).json({ erreur: 'Examen introuvable.' });
    await Examen.supprimer(id);
    if (ex.rows[0].edt_id) await toucher(ex.rows[0].edt_id);
    res.json({ ok: true });
  } catch (e) {
    echec(e, res);
  }
});

module.exports = router;