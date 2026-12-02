const express = require('express');
const pool = require('../config/db');
const {
  NIVEAUX,
  PARCOURS_L1_COMMUNS,
  PARCOURS_PAR_NIVEAU,
  estParcoursL1Commun,
} = require('../utils/constantes');
const { verifierToken, exigerRole } = require('../middlewares/auth');
const enseignantController = require('../controllers/enseignantController');
const wrap = require('../utils/wrap');

const router = express.Router();

// Niveaux, parcours et groupes de l'ENI
const SEMESTRES_PAR_NIVEAU = { L1: [1, 2], L2: [3, 4], L3: [5, 6], M1: [7, 8], M2: [9, 10] };
const GROUPES = ['G1', 'G2'];
const PARCOURS_L1_COMMUNS_SQL = [...PARCOURS_L1_COMMUNS, 'ISII'];

// Refuse un niveau, un parcours ou un groupe qui n'existe pas
function verifierClasse(niveau, parcours, groupe) {
  if (!NIVEAUX.includes(niveau)) return 'Le niveau doit être L1, L2, L3, M1 ou M2.';
  if (!PARCOURS_PAR_NIVEAU[niveau].includes(parcours)) {
    return `Le parcours ${parcours} n’existe pas en ${niveau} (choix : ${PARCOURS_PAR_NIVEAU[niveau].join(', ')}).`;
  }
  if (!GROUPES.includes(groupe)) return 'Le groupe doit être G1 ou G2.';
  return null;
}

function parcoursClasseCanonique(niveau, parcours) {
  return PARCOURS_PAR_NIVEAU[niveau]?.includes('IG') && parcours === 'ISII' ? 'IG' : parcours;
}

function matriculeEtudiantCanonique(niveau, parcours, matricule) {
  const valeur = String(matricule).trim();
  return PARCOURS_PAR_NIVEAU[niveau]?.includes('IG') && parcours === 'IG'
    ? `${valeur.replace(/\s+H-F$/i, '')} H-F`
    : valeur;
}

function pariteSemestre(valeur) {
  if (valeur === 'S1') return 1;
  if (valeur === 'S2') return 0;
  return null;
}

function appartientAuSemestre(semestre, semestreActif) {
  if (!semestreActif) return true;
  const parite = pariteSemestre(semestreActif);
  return parite !== null && Number(semestre) % 2 === parite;
}

// Référentiels simples : table, ordre d'affichage et champs modifiables
const SIMPLES = {
  matieres: {
    table: 'matieres',
    ordre: 'niveau, parcours, semestre, intitule',
  },
  surveillants: {
    table: 'surveillants',
    ordre: 'nom',
    champs: [
      { k: 'titre', nom: 'Le titre', defaut: 'Mr', valeurs: ['Mr', 'Mme'] },
      { k: 'nom', nom: 'Le nom' },
      { k: 'contact', nom: 'Le contact', facultatif: true },
    ],
    champs: [
      { k: 'titre', nom: 'Le titre', defaut: 'Mr', valeurs: ['Mr', 'Mme'] },
      { k: 'nom', nom: 'Le nom' },
      { k: 'contact', nom: 'Le contact', facultatif: true },
    ],
  },
  salles: {
    table: 'salles',
    ordre: 'nom',
    champs: [
      { k: 'nom', nom: 'Le nom' },
      { k: 'capacite', nom: 'La capacité', entier: true },
    ],
  },
};

const CH_ENSEIGNANTS = [
  { k: 'titre', nom: 'Le titre', defaut: 'Pr', valeurs: ['Pr', 'Dr', 'Mr', 'Mme'] },
  { k: 'nom', nom: 'Le nom' },
  { k: 'contact', nom: 'Le contact', facultatif: true },
];

const CH_ETUDIANTS = [
  { k: 'matricule', nom: 'Le numéro (matricule)' },
  { k: 'nom', nom: 'Le nom' },
  { k: 'niveau', nom: 'Le niveau' },
  { k: 'parcours', nom: 'Le parcours' },
  { k: 'groupe', nom: 'Le groupe' },
];

// Vérifie les champs envoyés ; renvoie la liste des valeurs dans l'ordre des champs
function verifier(champs, corps) {
  const valeurs = [];
  for (const c of champs) {
    let v = corps ? corps[c.k] : undefined;
    if (typeof v === 'string') v = v.trim();
    if (v === undefined || v === null || v === '') {
      if (c.defaut !== undefined) {
        valeurs.push(c.defaut);
        continue;
      }
      if (c.facultatif) {
        valeurs.push(null);
        continue;
      }
      return { erreur: `${c.nom} est obligatoire.` };
    }
    if (c.entier) {
      v = Number(v);
      if (!Number.isInteger(v) || v <= 0) return { erreur: `${c.nom} doit être un nombre entier positif.` };
    }
    if (c.valeurs && !c.valeurs.includes(v)) return { erreur: `${c.nom} n’est pas valide.` };
    valeurs.push(v);
  }
  return { valeurs };
}

function echecSql(e, res) {
  console.error(e);
  if (e.constraint === 'decharges_immutables') {
    return res.status(409).json({
      erreur: 'Les décharges sont conservées et ne peuvent pas être supprimées.',
    });
  }
  if (e.code === 'INVALID_LIST') return res.status(400).json({ erreur: e.message });
  if (e.code === 'MATIERE_ATTRIBUEE') return res.status(409).json({ erreur: e.message });
  if (e.code === '23505') return res.status(409).json({ erreur: 'Cette valeur existe déjà dans cette année.' });
  if (e.code === '23503') {
    return res.status(409).json({ erreur: 'Impossible : cet élément est utilisé ailleurs (examens, affectations…).' });
  }
  if (e.code === '23514' && e.constraint === 'enseignants_titre_check') {
    return res.status(409).json({
      erreur: 'La base de données doit être mise à jour pour accepter ce titre. Exécute la migration 20261022_titres_enseignants_monsieur_madame.sql.',
    });
  }
  if (e.code === '23514') return res.status(400).json({ erreur: 'Une valeur ne respecte pas les règles de la base de données.' });
  if (e.code === '22P02') return res.status(400).json({ erreur: 'Format de donnée invalide.' });
  res.status(500).json({ erreur: 'Erreur serveur.' });
}

const entierPositif = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

async function anneeExiste(id) {
  const r = await pool.query('SELECT 1 FROM annees_universitaires WHERE id = $1', [id]);
  return r.rowCount > 0;
}

router.post('/etudiants/import', verifierToken, exigerRole('admin'), async (req, res) => {
  const anneeId = entierPositif(req.body?.annee_id);
  const etudiants = req.body?.etudiants;
  if (!anneeId) return res.status(400).json({ erreur: 'Choisis une année universitaire.' });
  if (!(await anneeExiste(anneeId))) {
    return res.status(400).json({ erreur: 'Année universitaire introuvable.' });
  }
  if (!Array.isArray(etudiants) || etudiants.length === 0) {
    return res.status(400).json({ erreur: 'Le fichier ne contient aucun étudiant.' });
  }
  if (etudiants.length > 5000) {
    return res.status(400).json({ erreur: 'Le fichier ne peut pas contenir plus de 5 000 lignes.' });
  }

  const lignesValides = [];
  const erreurs = [];
  etudiants.forEach((etudiant, index) => {
    const ligne = Number.isSafeInteger(etudiant?.ligne_excel) && etudiant.ligne_excel >= 2
      ? etudiant.ligne_excel
      : index + 2;
    const champs = etudiant && typeof etudiant === 'object' && !Array.isArray(etudiant)
      ? Object.fromEntries(CH_ETUDIANTS.map(({ k }) => [
        k,
        typeof etudiant[k] === 'string' || typeof etudiant[k] === 'number'
          ? String(etudiant[k]).trim()
          : '',
      ]))
      : {};
    const resultat = verifier(CH_ETUDIANTS, champs);
    if (resultat.erreur) {
      erreurs.push({ ligne, erreur: resultat.erreur });
      return;
    }

    const [matriculeSaisi, nom, niveauSaisi, parcoursSaisi, groupeSaisi] = resultat.valeurs;
    const niveau = niveauSaisi.toUpperCase();
    const parcoursNormalise = parcoursSaisi.trim().toUpperCase();
    const parcoursAlias = { ISII: 'IG', ILSI: 'GB', ISRI: 'SR' };
    const parcours = parcoursClasseCanonique(niveau, parcoursAlias[parcoursNormalise] || parcoursNormalise);
    const groupeNormalise = groupeSaisi.trim().toUpperCase();
    const groupe = /^GROUPE\s*[12]$/.test(groupeNormalise)
      ? `G${groupeNormalise.match(/[12]/)[0]}`
      : groupeNormalise;
    const classeErr = verifierClasse(niveau, parcours, groupe);
    if (classeErr) {
      erreurs.push({ ligne, erreur: classeErr });
      return;
    }

    lignesValides.push({
      ligne,
      matricule: matriculeEtudiantCanonique(niveau, parcours, matriculeSaisi),
      nom,
      niveau,
      parcours,
      groupe,
    });
  });

  const matricules = new Set();
  const lignesUnicas = [];
  let doublons = 0;
  for (const etudiant of lignesValides) {
    const cle = etudiant.matricule.toLocaleLowerCase();
    if (matricules.has(cle)) {
      doublons += 1;
    } else {
      matricules.add(cle);
      lignesUnicas.push(etudiant);
    }
  }

  let ajoutes = 0;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existants = lignesUnicas.length
      ? await client.query(
        'SELECT lower(matricule) AS matricule FROM etudiants WHERE annee_id = $1 AND lower(matricule) = ANY($2::text[])',
        [anneeId, lignesUnicas.map((etudiant) => etudiant.matricule.toLocaleLowerCase())]
      )
      : { rows: [] };
    const matriculesExistants = new Set(existants.rows.map((etudiant) => etudiant.matricule));
    const classes = new Map();
    const aInserer = [];

    for (const etudiant of lignesUnicas) {
      const cle = etudiant.matricule.toLocaleLowerCase();
      if (matriculesExistants.has(cle)) {
        doublons += 1;
        continue;
      }

      const cleClasse = `${etudiant.niveau}|${etudiant.parcours}|${etudiant.groupe}`;
      let classeId = classes.get(cleClasse);
      if (!classeId) {
        const classe = await client.query(
          `INSERT INTO classes (annee_id, niveau, parcours, groupe)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (annee_id, niveau, parcours, groupe)
           DO UPDATE SET niveau = EXCLUDED.niveau
           RETURNING id`,
          [anneeId, etudiant.niveau, etudiant.parcours, etudiant.groupe]
        );
        classeId = classe.rows[0].id;
        classes.set(cleClasse, classeId);
      }

      aInserer.push([etudiant.matricule, etudiant.nom, classeId, anneeId]);
    }

    if (aInserer.length) {
      const valeurs = [];
      const rangs = aInserer.map((etudiant, index) => {
        const debut = index * 4;
        valeurs.push(...etudiant);
        return `($${debut + 1}, $${debut + 2}, $${debut + 3}, $${debut + 4})`;
      });
      const insertion = await client.query(
        `INSERT INTO etudiants (matricule, nom, classe_id, annee_id)
         VALUES ${rangs.join(', ')}
         ON CONFLICT DO NOTHING
         RETURNING id`,
        valeurs
      );
      ajoutes = insertion.rowCount;
      doublons += aInserer.length - insertion.rowCount;
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    return echecSql(e, res);
  } finally {
    client.release();
  }

  res.json({
    ajoutes,
    doublons,
    erreurs: erreurs.slice(0, 50),
    nombreErreurs: erreurs.length,
  });
});

async function idClasse(anneeId, niveau, parcours, groupe) {
  const r = await pool.query(
    `INSERT INTO classes (annee_id, niveau, parcours, groupe) VALUES ($1, $2, $3, $4)
     ON CONFLICT (annee_id, niveau, parcours, groupe) DO UPDATE SET niveau = EXCLUDED.niveau
     RETURNING id`,
    [anneeId, niveau, parcours, groupe]
  );
  return r.rows[0].id;
}

function lireIds(valeur, nom) {
  if (valeur === undefined) return [];
  if (!Array.isArray(valeur)) throw Object.assign(new Error(`La liste ${nom} est invalide.`), { code: 'INVALID_LIST' });
  const ids = valeur.map(entierPositif);
  if (ids.some((id) => !id)) throw Object.assign(new Error(`La liste ${nom} est invalide.`), { code: 'INVALID_LIST' });
  return [...new Set(ids)];
}

async function lierMatieres(client, enseignantId, anneeId, ids, semestreActif) {
  const parite = semestreActif ? pariteSemestre(semestreActif) : null;
  if (semestreActif && parite === null) {
    throw Object.assign(new Error('Le semestre actif est invalide.'), { code: 'INVALID_LIST' });
  }
  if (parite === null) {
    await client.query('DELETE FROM enseignant_matieres WHERE enseignant_id = $1', [enseignantId]);
  } else {
    await client.query(
      `DELETE FROM enseignant_matieres em USING matieres m
       WHERE em.enseignant_id = $1 AND em.matiere_id = m.id
         AND m.annee_id = $2 AND m.semestre IS NOT NULL AND MOD(m.semestre, 2) = $3`,
      [enseignantId, anneeId, parite]
    );
  }
  if (!ids.length) return;
  const disponibles = await client.query(
    'SELECT id, semestre FROM matieres WHERE annee_id = $1 AND id = ANY($2::int[])',
    [anneeId, ids]
  );
  if (disponibles.rowCount !== ids.length) {
    throw Object.assign(new Error('Une matière sélectionnée est introuvable dans cette année.'), { code: 'INVALID_LIST' });
  }
  const matieresDuSemestre = parite === null
    ? ids
    : disponibles.rows
      .filter((matiere) => matiere.semestre !== null && Number(matiere.semestre) % 2 === parite)
      .map((matiere) => matiere.id);
  if (matieresDuSemestre.length !== ids.length) {
    throw Object.assign(new Error('Une matière sélectionnée ne correspond pas au semestre actif.'), { code: 'INVALID_LIST' });
  }
  if (!matieresDuSemestre.length) return;
  const dejaAttribuees = await client.query(
    `SELECT m.intitule, e.nom
     FROM enseignant_matieres em
     JOIN matieres m ON m.id = em.matiere_id
     JOIN enseignants e ON e.id = em.enseignant_id
     WHERE em.matiere_id = ANY($1::int[]) AND em.enseignant_id <> $2`,
    [matieresDuSemestre, enseignantId]
  );
  if (dejaAttribuees.rowCount) {
    const noms = [...new Set(dejaAttribuees.rows.map((m) => m.intitule))].join(', ');
    throw Object.assign(new Error(`Ces matières sont déjà attribuées à un autre enseignant : ${noms}.`), { code: 'MATIERE_ATTRIBUEE' });
  }
  await client.query(
    `INSERT INTO enseignant_matieres (enseignant_id, matiere_id)
     SELECT $1, unnest($2::int[])`,
    [enseignantId, matieresDuSemestre]
  );
}

async function classesPourAnnee(anneeId, ids) {
  const r = await pool.query(
    `SELECT id, niveau, parcours, groupe
     FROM classes WHERE annee_id = $1 AND id = ANY($2::int[])
     ORDER BY niveau, parcours, groupe`,
    [anneeId, ids]
  );
  if (r.rowCount !== ids.length) {
    throw Object.assign(new Error('Une des classes sélectionnées est introuvable dans cette année.'), { code: 'INVALID_LIST' });
  }
  return r.rows;
}

async function classesPartageesL1(anneeId, classes) {
  const selectionneParcoursCommun = classes.some((classe) =>
    classe.niveau === 'L1' && estParcoursL1Commun(classe.parcours));
  if (!selectionneParcoursCommun) return classes;
  const r = await pool.query(
    `SELECT id, niveau, parcours, groupe
     FROM classes
     WHERE annee_id = $1 AND niveau = 'L1' AND parcours = ANY($2::text[])
     ORDER BY parcours, groupe, id`,
    [anneeId, PARCOURS_L1_COMMUNS_SQL]
  );
  const autresClasses = classes.filter((classe) =>
    classe.niveau !== 'L1' || !estParcoursL1Commun(classe.parcours));
  return [...new Map([...autresClasses, ...r.rows].map((classe) => [classe.id, classe])).values()];
}

function libelleParcoursL1(parcours) {
  const parcoursL1 = String(parcours || '').split(', ').filter(Boolean);
  if (parcoursL1.length && parcoursL1.every(estParcoursL1Commun)) {
    return 'PRO/ISSI';
  }
  return parcoursL1.join(', ') || 'PRO/ISSI';
}

function validerSemestre(valeur, classes) {
  const niveaux = new Set(classes.map((c) => c.niveau));
  if (niveaux.size !== 1) {
    throw Object.assign(new Error('Une matière peut concerner plusieurs parcours, mais doit rester dans un seul niveau.'), { code: 'INVALID_LIST' });
  }
  const semestre = entierPositif(valeur);
  const semestresPossibles = [...new Set(classes.flatMap((c) => SEMESTRES_PAR_NIVEAU[c.niveau] || []))];
  if (!semestre || !semestresPossibles.includes(semestre)) {
    throw Object.assign(new Error('Choisis un semestre correspondant aux niveaux des classes sélectionnées.'), { code: 'INVALID_LIST' });
  }
  return semestre;
}

function validerSemestreActif(semestreActif, classes) {
  const niveaux = new Set(classes.map((classe) => classe.niveau));
  if (niveaux.size !== 1) {
    throw Object.assign(new Error('Une matière peut concerner plusieurs parcours, mais doit rester dans un seul niveau.'), { code: 'INVALID_LIST' });
  }
  const parite = pariteSemestre(semestreActif);
  const semestre = (SEMESTRES_PAR_NIVEAU[classes[0].niveau] || []).find((valeur) => valeur % 2 === parite);
  if (parite === null || !semestre) {
    throw Object.assign(new Error('Le semestre actif ne correspond pas aux classes sélectionnées.'), { code: 'INVALID_LIST' });
  }
  return semestre;
}

async function enregistrerClassesMatiere(client, matiereId, classeIds) {
  await client.query('DELETE FROM matiere_classes WHERE matiere_id = $1', [matiereId]);
  await client.query(
    `INSERT INTO matiere_classes (matiere_id, classe_id)
     SELECT $1, unnest($2::int[])`,
    [matiereId, classeIds]
  );
}

// ---------- Choix proposés dans les formulaires ----------
router.get('/options/:nom', async (req, res) => {
  const anneeId = entierPositif(req.query.annee_id);
  if (!anneeId) return res.status(400).json({ erreur: 'Choisis une année universitaire.' });
  if (!['matieres', 'classes'].includes(req.params.nom)) return res.status(404).json({ erreur: 'Liste inconnue.' });
  const parite = req.query.semestre_actif ? pariteSemestre(req.query.semestre_actif) : null;
  if (req.query.semestre_actif && parite === null) return res.status(400).json({ erreur: 'Le semestre actif est invalide.' });
  try {
    if (req.params.nom === 'classes') {
      const niveauxDisponibles = [];
      const parcoursDisponibles = [];
      Object.entries(PARCOURS_PAR_NIVEAU).forEach(([niveau, parcours]) => {
        parcours.forEach((code) => {
          niveauxDisponibles.push(niveau);
          parcoursDisponibles.push(code);
        });
      });
      await pool.query(
        `INSERT INTO classes (annee_id, niveau, parcours, groupe)
         SELECT $1, classe.niveau, classe.parcours, groupe.groupe
         FROM unnest($2::text[], $3::text[]) AS classe(niveau, parcours)
         CROSS JOIN unnest($4::text[]) AS groupe(groupe)
         ON CONFLICT (annee_id, niveau, parcours, groupe) DO NOTHING`,
        [anneeId, niveauxDisponibles, parcoursDisponibles, GROUPES]
      );
      const r = await pool.query(
        `SELECT id, niveau, parcours, groupe
         FROM classes WHERE annee_id = $1
         ORDER BY niveau, parcours, groupe`,
        [anneeId]
      );
      const ordreNiveaux = Object.keys(PARCOURS_PAR_NIVEAU);
      r.rows.sort((a, b) => (
        ordreNiveaux.indexOf(a.niveau) - ordreNiveaux.indexOf(b.niveau)
        || PARCOURS_PAR_NIVEAU[a.niveau].indexOf(a.parcours)
          - PARCOURS_PAR_NIVEAU[b.niveau].indexOf(b.parcours)
        || a.groupe.localeCompare(b.groupe)
      ));
      return res.json(r.rows.map((c) => ({
        valeur: String(c.id),
        label: `${c.niveau} · ${c.parcours} · ${c.groupe}`,
        groupe: `${c.niveau} · ${c.parcours}`,
        groupeClasse: c.groupe,
        niveau: c.niveau,
        parcours: c.parcours,
      })));
    }
    const r = await pool.query(
      `SELECT m.id, m.intitule, m.niveau, m.parcours, m.semestre,
              COALESCE((
                SELECT string_agg(DISTINCT UPPER(c.parcours), ', ' ORDER BY UPPER(c.parcours))
                FROM matiere_classes mc
                JOIN classes c ON c.id = mc.classe_id
                WHERE mc.matiere_id = m.id
              ), m.parcours) AS parcours_classes,
              em.enseignant_id AS attribuee_a,
              en.nom AS enseignant
       FROM matieres m
       LEFT JOIN enseignant_matieres em ON em.matiere_id = m.id
       LEFT JOIN enseignants en ON en.id = em.enseignant_id
       WHERE m.annee_id = $1
         AND ($2::int IS NULL OR (m.semestre IS NOT NULL AND MOD(m.semestre, 2) = $2))
       ORDER BY m.niveau, m.parcours, m.semestre NULLS LAST, m.intitule`,
      [anneeId, parite]
    );
    res.json(
      r.rows.map((m) => ({
        valeur: String(m.id),
        label: `${m.niveau} · ${m.niveau === 'L1' ? libelleParcoursL1(m.parcours_classes) : m.parcours_classes} · ${m.intitule}${m.enseignant ? ` — ${m.enseignant}` : ''}`,
        groupe: `${m.niveau} · ${m.niveau === 'L1' ? libelleParcoursL1(m.parcours_classes) : m.parcours_classes}`,
        attribuee_a: m.attribuee_a,
        enseignant: m.enseignant,
      }))
    );
  } catch (e) {
    echecSql(e, res);
  }
});

// ---------- Lister (de l'année choisie) ----------
router.get('/enseignants/:id', verifierToken, wrap(enseignantController.detail));

router.get('/:ressource', async (req, res) => {
  const { ressource } = req.params;
  const anneeId = entierPositif(req.query.annee_id);
  if (!anneeId) return res.status(400).json({ erreur: 'Choisis une année universitaire.' });
  const parite = req.query.semestre_actif ? pariteSemestre(req.query.semestre_actif) : null;
  if (req.query.semestre_actif && parite === null) return res.status(400).json({ erreur: 'Le semestre actif est invalide.' });
  try {
    if (ressource === 'etudiants') {
      // filtres (niveau, parcours, groupe) et recherche (nom ou numéro) faits par la base de données
      const cond = ['e.annee_id = $1'];
      const val = [anneeId];
      const ajouter = (sql, v) => {
        val.push(v);
        cond.push(sql.replace(/\?/g, `$${val.length}`));
      };
      if (req.query.niveau) ajouter('c.niveau = ?', String(req.query.niveau));
      if (req.query.parcours === 'PRO/ISSI') {
        val.push(PARCOURS_L1_COMMUNS_SQL);
        cond.push(`c.niveau = 'L1' AND c.parcours = ANY($${val.length}::text[])`);
      }
      else if (req.query.parcours === 'ISII' || req.query.parcours === 'IG') {
        cond.push("c.parcours IN ('IG', 'ISII')");
      }
      else if (req.query.parcours) ajouter('c.parcours = ?', String(req.query.parcours));
      if (req.query.groupe) ajouter('c.groupe = ?', String(req.query.groupe));
      if (req.query.enrole === 'true' || req.query.enrole === 'false') {
        ajouter('e.enrole = ?::boolean', String(req.query.enrole));
      }
      const q = String(req.query.q || '').trim();
      if (q) ajouter('(e.nom ILIKE ? OR e.matricule ILIKE ?)', `%${q.replace(/[\\%_]/g, '\\$&')}%`);

      const r = await pool.query(
        `SELECT e.id, e.matricule, e.nom, e.enrole, c.niveau, c.parcours, c.groupe
         FROM etudiants e
         JOIN classes c ON c.id = e.classe_id
         WHERE ${cond.join(' AND ')}
         ORDER BY e.nom`,
        val
      );
      return res.json(r.rows);
    }

    if (ressource === 'matieres') {
      const r = await pool.query(
        `SELECT m.id, m.intitule, m.mode_evaluation, m.semestre,
                COALESCE((
                  SELECT json_agg(mc.classe_id::text ORDER BY c.niveau, c.parcours, c.groupe)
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
                  SELECT json_agg(en.nom ORDER BY en.nom)
                  FROM enseignant_matieres em
                  JOIN enseignants en ON en.id = em.enseignant_id
                  WHERE em.matiere_id = m.id
                ), '[]'::json) AS enseignants
         FROM matieres m
         WHERE m.annee_id = $1
           AND ($2::int IS NULL OR (m.semestre IS NULL OR MOD(m.semestre, 2) = $2))
         ORDER BY m.niveau, m.parcours, m.semestre NULLS LAST, m.intitule`,
        [anneeId, parite]
      );
      return res.json(r.rows);
    }

    if (ressource === 'enseignants') {
      const cond = ['en.annee_id = $1'];
      const val = [anneeId];
      const ajouter = (sql, v) => {
        val.push(v);
        cond.push(sql.replace(/\?/g, `$${val.length}`));
      };
      const filtrerClasse = (champ, valeur) => {
        const parametreSemestre = val.length + 1;
        val.push(parite);
        const parametreValeur = val.length + 1;
        val.push(String(valeur));
        cond.push(`EXISTS (
          SELECT 1 FROM enseignant_matieres em
          JOIN matieres m ON m.id = em.matiere_id
          JOIN matiere_classes mc ON mc.matiere_id = m.id
          JOIN classes c ON c.id = mc.classe_id
          WHERE em.enseignant_id = en.id
            AND ($${parametreSemestre}::int IS NULL OR (m.semestre IS NOT NULL AND MOD(m.semestre, 2) = $${parametreSemestre}))
            AND c.${champ} = $${parametreValeur})`);
      };
      const filtrerParcoursL1Commun = () => {
        const parametreSemestre = val.length + 1;
        val.push(parite);
        const parametreParcours = val.length + 1;
        val.push(PARCOURS_L1_COMMUNS_SQL);
        cond.push(`EXISTS (
          SELECT 1 FROM enseignant_matieres em
          JOIN matieres m ON m.id = em.matiere_id
          JOIN matiere_classes mc ON mc.matiere_id = m.id
          JOIN classes c ON c.id = mc.classe_id
          WHERE em.enseignant_id = en.id
            AND ($${parametreSemestre}::int IS NULL OR (m.semestre IS NOT NULL AND MOD(m.semestre, 2) = $${parametreSemestre}))
            AND c.niveau = 'L1' AND c.parcours = ANY($${parametreParcours}::text[]))`);
      };
      const q = String(req.query.q || '').trim();
      if (q) {
        const motif = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
        ajouter(`(
          en.nom ILIKE ? OR en.titre ILIKE ? OR COALESCE(en.contact, '') ILIKE ?
          OR EXISTS (
            SELECT 1 FROM enseignant_matieres em
            JOIN matieres m ON m.id = em.matiere_id
            LEFT JOIN matiere_classes mc ON mc.matiere_id = m.id
            LEFT JOIN classes c ON c.id = mc.classe_id
            WHERE em.enseignant_id = en.id
              AND (m.intitule ILIKE ? OR c.niveau ILIKE ? OR c.parcours ILIKE ?)
          )
        )`, motif);
      }
      if (parite !== null) {
        ajouter(`EXISTS (
          SELECT 1 FROM enseignant_matieres em
          JOIN matieres m ON m.id = em.matiere_id
          WHERE em.enseignant_id = en.id AND m.semestre IS NOT NULL AND MOD(m.semestre, 2) = ?)`, parite);
      }
      if (req.query.niveau) {
        filtrerClasse('niveau', req.query.niveau);
      }
      if (req.query.parcours === 'PRO/ISSI') {
        filtrerParcoursL1Commun();
      } else if (req.query.parcours) {
        filtrerClasse('parcours', req.query.parcours);
      }
      if (req.query.classe) {
        const [niveau, parcours, ...reste] = String(req.query.classe).split('|');
        if (!niveau || !parcours || reste.length) {
          return res.status(400).json({ erreur: 'La classe sélectionnée est invalide.' });
        }
        const parametreSemestre = val.length + 1;
        val.push(parite);
        const parametreNiveau = val.length + 1;
        val.push(niveau);
        const parametreParcours = val.length + 1;
        val.push(parcours);
        cond.push(`EXISTS (
          SELECT 1 FROM enseignant_matieres em
          JOIN matieres m ON m.id = em.matiere_id
          JOIN matiere_classes mc ON mc.matiere_id = em.matiere_id
          JOIN classes c ON c.id = mc.classe_id
          WHERE em.enseignant_id = en.id
            AND ($${parametreSemestre}::int IS NULL OR (m.semestre IS NOT NULL AND MOD(m.semestre, 2) = $${parametreSemestre}))
            AND c.niveau = $${parametreNiveau} AND c.parcours = $${parametreParcours})`);
      }
      if (req.query.classe_id) {
        const classeId = entierPositif(req.query.classe_id);
        if (!classeId) return res.status(400).json({ erreur: 'La classe sélectionnée est invalide.' });
        filtrerClasse('id', classeId);
      }
      const parametreSemestre = val.length + 1;
      val.push(parite);
      const r = await pool.query(
        `SELECT en.id, en.titre, en.nom, en.contact,
                COALESCE((SELECT json_agg(DISTINCT m.id::text)
                          FROM enseignant_matieres em JOIN matieres m ON m.id = em.matiere_id
                          WHERE em.enseignant_id = en.id
                            AND ($${parametreSemestre}::int IS NULL OR (m.semestre IS NOT NULL AND MOD(m.semestre, 2) = $${parametreSemestre}))),
                          '[]'::json) AS matieres_cles,
                COALESCE((SELECT json_agg(DISTINCT m.intitule ORDER BY m.intitule)
                          FROM enseignant_matieres em JOIN matieres m ON m.id = em.matiere_id
                          WHERE em.enseignant_id = en.id
                            AND ($${parametreSemestre}::int IS NULL OR (m.semestre IS NOT NULL AND MOD(m.semestre, 2) = $${parametreSemestre})))
                          , '[]'::json) AS matieres,
                COALESCE((SELECT json_agg(classes.libelle ORDER BY classes.niveau, classes.parcours)
                          FROM (
                            SELECT DISTINCT c.niveau, c.parcours,
                                   c.niveau || ' ' || c.parcours AS libelle
                            FROM enseignant_matieres em
                            JOIN matieres m ON m.id = em.matiere_id
                            JOIN matiere_classes mc ON mc.matiere_id = em.matiere_id
                            JOIN classes c ON c.id = mc.classe_id
                            WHERE em.enseignant_id = en.id
                              AND ($${parametreSemestre}::int IS NULL OR (m.semestre IS NOT NULL AND MOD(m.semestre, 2) = $${parametreSemestre}))
                          ) classes), '[]'::json) AS classes
         FROM enseignants en
         WHERE ${cond.join(' AND ')}
         ORDER BY en.nom`,
        val
      );
      return res.json(r.rows);
    }

    if (ressource === 'salles') {
      const r = await pool.query(
        `SELECT s.id, s.nom, s.capacite, s.colonnes, s.annee_id,
                (SELECT COUNT(*)::int FROM affectations a WHERE a.salle_id = s.id) AS nb_classes
         FROM salles s
         WHERE s.annee_id = $1
         ORDER BY s.nom`,
        [anneeId]
      );
      return res.json(
        r.rows.map((s) => ({
          ...s,
          occupation: s.nb_classes > 0 ? 'Occupée' : 'Libre',
        }))
      );
    }

    const ref = SIMPLES[ressource];
    if (!ref) return res.status(404).json({ erreur: 'Référentiel inconnu.' });
    const r = await pool.query(`SELECT * FROM ${ref.table} WHERE annee_id = $1 ORDER BY ${ref.ordre}`, [anneeId]);
    res.json(r.rows);
  } catch (e) {
    echecSql(e, res);
  }
});

// ---------- Ajouter (dans l'année choisie) ----------
router.post('/:ressource', async (req, res) => {
  const { ressource } = req.params;
  const anneeId = entierPositif(req.body?.annee_id);
  if (!anneeId) return res.status(400).json({ erreur: 'Choisis une année universitaire.' });
  try {
    if (!(await anneeExiste(anneeId))) return res.status(400).json({ erreur: 'Année universitaire introuvable.' });

    if (ressource === 'etudiants') {
      const { valeurs, erreur } = verifier(CH_ETUDIANTS, req.body);
      if (erreur) return res.status(400).json({ erreur });
      const [matriculeSaisi, nom, niveau, parcoursSaisi, groupe] = valeurs;
      const parcours = parcoursClasseCanonique(niveau, parcoursSaisi);
      const classeErr = verifierClasse(niveau, parcours, groupe);
      if (classeErr) return res.status(400).json({ erreur: classeErr });
      const classeId = await idClasse(anneeId, niveau, parcours, groupe);
      const matricule = matriculeEtudiantCanonique(niveau, parcours, matriculeSaisi);
      const r = await pool.query(
        'INSERT INTO etudiants (matricule, nom, classe_id, annee_id) VALUES ($1, $2, $3, $4) RETURNING id',
        [matricule, nom, classeId, anneeId]
      );
      return res.status(201).json({ id: r.rows[0].id });
    }

    if (ressource === 'matieres') {
      const intitule = String(req.body?.intitule || '').trim();
      const mode = req.body?.mode_evaluation || 'nr';
      const classeIds = lireIds(req.body?.classes, 'classes');
      if (!intitule || !classeIds.length) {
        return res.status(400).json({ erreur: 'L’intitulé et au moins une classe sont obligatoires.' });
      }
      if (!['nr', 'np'].includes(mode)) return res.status(400).json({ erreur: 'Le mode d’évaluation n’est pas valide.' });
      const classes = await classesPartageesL1(anneeId, await classesPourAnnee(anneeId, classeIds));
      const semestre = req.body.semestre !== undefined
        ? validerSemestre(req.body.semestre, classes)
        : validerSemestreActif(req.body.semestre_actif, classes);
      if (!appartientAuSemestre(semestre, req.body.semestre_actif)) {
        return res.status(400).json({ erreur: 'Choisis une session correspondant au semestre actif.' });
      }
      const premiere = classes[0];
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const r = await client.query(
          `INSERT INTO matieres
             (intitule, niveau, parcours, groupe, mode_evaluation, semestre, annee_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id`,
          [intitule, premiere.niveau, premiere.parcours, premiere.groupe, mode, semestre, anneeId]
        );
        await enregistrerClassesMatiere(client, r.rows[0].id, classes.map((c) => c.id));
        await client.query('COMMIT');
        return res.status(201).json({ id: r.rows[0].id });
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally {
        client.release();
      }
    }

    if (ressource === 'enseignants') {
      const { valeurs, erreur } = verifier(CH_ENSEIGNANTS, req.body);
      if (erreur) return res.status(400).json({ erreur });
      const matieres = lireIds(req.body?.matieres, 'matières');
      const [titre, nom, contact] = valeurs;
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const r = await client.query(
          'INSERT INTO enseignants (titre, nom, contact, annee_id) VALUES ($1, $2, $3, $4) RETURNING id',
          [titre, nom, contact, anneeId]
        );
        await lierMatieres(client, r.rows[0].id, anneeId, matieres, req.body?.semestre_actif);
        await client.query('COMMIT');
        return res.status(201).json({ id: r.rows[0].id });
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally {
        client.release();
      }
    }

    const ref = SIMPLES[ressource];
    if (!ref) return res.status(404).json({ erreur: 'Référentiel inconnu.' });
    const { valeurs, erreur } = verifier(ref.champs, req.body);
    if (erreur) return res.status(400).json({ erreur });
    const colonnes = [...ref.champs.map((c) => c.k), 'annee_id'].join(', ');
    const marques = [...ref.champs, { k: 'annee_id' }].map((_, i) => `$${i + 1}`).join(', ');
    const r = await pool.query(
      `INSERT INTO ${ref.table} (${colonnes}) VALUES (${marques}) RETURNING id`,
      [...valeurs, anneeId]
    );
    res.status(201).json({ id: r.rows[0].id });
  } catch (e) {
    echecSql(e, res);
  }
});

// ---------- Modifier ----------
router.put('/:ressource/:id', async (req, res) => {
  const { ressource, id } = req.params;
  try {
    if (ressource === 'etudiants') {
      const { valeurs, erreur } = verifier(CH_ETUDIANTS, req.body);
      if (erreur) return res.status(400).json({ erreur });
      const [matricule, nom, niveau, parcoursSaisi, groupe] = valeurs;
      const parcours = parcoursClasseCanonique(niveau, parcoursSaisi);
      const classeErr = verifierClasse(niveau, parcours, groupe);
      if (classeErr) return res.status(400).json({ erreur: classeErr });
      const e = await pool.query('SELECT annee_id FROM etudiants WHERE id = $1', [id]);
      if (!e.rowCount) return res.status(404).json({ erreur: 'Introuvable.' });
      const classeId = await idClasse(e.rows[0].annee_id, niveau, parcours, groupe);
      await pool.query('UPDATE etudiants SET matricule = $1, nom = $2, classe_id = $3 WHERE id = $4', [
        matricule,
        nom,
        classeId,
        id,
      ]);
      return res.json({ ok: true });
    }

    if (ressource === 'matieres') {
      const intitule = String(req.body?.intitule || '').trim();
      const mode = req.body?.mode_evaluation;
      const classeIds = lireIds(req.body?.classes, 'classes');
      const id = entierPositif(req.params.id);
      if (!id) return res.status(400).json({ erreur: 'Identifiant de matière invalide.' });
      if (!intitule || !classeIds.length) {
        return res.status(400).json({ erreur: 'L’intitulé et au moins une classe sont obligatoires.' });
      }
      if (!['nr', 'np'].includes(mode)) return res.status(400).json({ erreur: 'Le mode d’évaluation n’est pas valide.' });
      const actuelle = await pool.query('SELECT annee_id FROM matieres WHERE id = $1', [id]);
      if (!actuelle.rowCount) return res.status(404).json({ erreur: 'Introuvable.' });
      const classes = await classesPartageesL1(
        actuelle.rows[0].annee_id,
        await classesPourAnnee(actuelle.rows[0].annee_id, classeIds)
      );
      const semestre = req.body.semestre !== undefined
        ? validerSemestre(req.body.semestre, classes)
        : validerSemestreActif(req.body.semestre_actif, classes);
      if (!appartientAuSemestre(semestre, req.body.semestre_actif)) {
        return res.status(400).json({ erreur: 'Choisis une session correspondant au semestre actif.' });
      }
      const premiere = classes[0];
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `UPDATE matieres
           SET intitule = $1, niveau = $2, parcours = $3, groupe = $4,
               mode_evaluation = $5, semestre = $6
           WHERE id = $7`,
          [intitule, premiere.niveau, premiere.parcours, premiere.groupe, mode, semestre, id]
        );
        await enregistrerClassesMatiere(client, id, classeIds);
        await client.query('COMMIT');
        return res.json({ ok: true });
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally {
        client.release();
      }
    }

    if (ressource === 'enseignants') {
      const { valeurs, erreur } = verifier(CH_ENSEIGNANTS, req.body);
      if (erreur) return res.status(400).json({ erreur });
      const matieres = lireIds(req.body?.matieres, 'matières');
      const e = await pool.query('SELECT annee_id, titre FROM enseignants WHERE id = $1', [id]);
      if (!e.rowCount) return res.status(404).json({ erreur: 'Introuvable.' });
      const [titre, nom, contact] = valeurs;
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          'UPDATE enseignants SET titre = $1, nom = $2, contact = $3 WHERE id = $4',
          [titre || e.rows[0].titre, nom, contact, id]
        );
        await lierMatieres(client, id, e.rows[0].annee_id, matieres, req.body?.semestre_actif);
        await client.query('COMMIT');
        return res.json({ ok: true });
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    const ref = SIMPLES[ressource];
    if (!ref) return res.status(404).json({ erreur: 'Référentiel inconnu.' });
    const { valeurs, erreur } = verifier(ref.champs, req.body);
    if (erreur) return res.status(400).json({ erreur });
    const affectations = ref.champs.map((c, i) => `${c.k} = $${i + 1}`).join(', ');
    const r = await pool.query(
      `UPDATE ${ref.table} SET ${affectations} WHERE id = $${ref.champs.length + 1}`,
      [...valeurs, id]
    );
    if (!r.rowCount) return res.status(404).json({ erreur: 'Introuvable.' });
    res.json({ ok: true });
  } catch (e) {
    echecSql(e, res);
  }
});

// ---------- Supprimer ----------
router.delete('/:ressource/:id', async (req, res) => {
  const { ressource, id } = req.params;
  try {
    const table =
      ressource === 'etudiants' ? 'etudiants' : ressource === 'enseignants' ? 'enseignants' : SIMPLES[ressource]?.table;
    if (!table) return res.status(404).json({ erreur: 'Référentiel inconnu.' });
    const r = await pool.query(`DELETE FROM ${table} WHERE id = $1`, [id]);
    if (!r.rowCount) return res.status(404).json({ erreur: 'Introuvable.' });
    res.json({ ok: true });
  } catch (e) {
    echecSql(e, res);
  }
});

module.exports = router;