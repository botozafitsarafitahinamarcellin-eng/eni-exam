const Matiere = require('../models/Matiere');
const HttpError = require('../utils/HttpError');
const { entier, requis } = require('../utils/valider');
const { MODES } = require('../utils/constantes');

const SEMESTRES_PAR_NIVEAU = { L1: [1, 2], L2: [3, 4], L3: [5, 6], M1: [7, 8], M2: [9, 10] };

function lireClasses(valeur) {
  if (!Array.isArray(valeur) || !valeur.length) throw new HttpError(400, 'Choisis au moins une classe.');
  const ids = [...new Set(valeur.map((v) => entier(v, 'classe')))];
  if (ids.some((id) => id < 1)) throw new HttpError(400, 'Une classe sélectionnée est invalide.');
  return ids;
}

async function classesOuErreur(ids) {
  const classes = await Matiere.classes(ids);
  if (classes.length !== ids.length) throw new HttpError(404, 'Une des classes sélectionnées est introuvable.');
  if (classes.some((c) => c.annee_id !== classes[0].annee_id)) {
    throw new HttpError(400, 'Toutes les classes doivent appartenir à la même année.');
  }
  return classes;
}

async function partagerMatiereL1(classes) {
  if (!classes.some((classe) => classe.niveau === 'L1')) return classes;
  const classesL1 = await Matiere.classesParAnneeEtNiveau(classes[0].annee_id, 'L1');
  return [...new Map([...classes, ...classesL1].map((classe) => [classe.id, classe])).values()];
}

function verifierChamps({ mode_evaluation, semestre }, classes) {
  if (!MODES.includes(mode_evaluation)) {
    throw new HttpError(400, "Mode d'évaluation invalide (nr : normale + rattrapage, np : normale + projet).");
  }
  if (new Set(classes.map((c) => c.niveau)).size !== 1) {
    throw new HttpError(400, 'Une matière peut concerner plusieurs parcours, mais doit rester dans un seul niveau.');
  }
  const semester = Number(semestre);
  const disponibles = [...new Set(classes.flatMap((c) => SEMESTRES_PAR_NIVEAU[c.niveau] || []))];
  if (!Number.isInteger(semester) || !disponibles.includes(semester)) {
    throw new HttpError(400, 'Choisis une session correspondant aux niveaux des classes sélectionnées.');
  }
  return semester;
}

async function matiereOu404(id) {
  const m = await Matiere.trouver(entier(id, 'id'));
  if (!m) throw new HttpError(404, 'Matière introuvable.');
  return m;
}

exports.lister = async (req, res) => {
  res.json(await Matiere.lister(req.query));
};

exports.detail = async (req, res) => {
  res.json(await matiereOu404(req.params.id));
};

exports.creer = async (req, res) => {
  requis(req.body, ['intitule', 'classes', 'semestre']);
  const classes = await partagerMatiereL1(await classesOuErreur(lireClasses(req.body.classes)));
  const donnees = {
    intitule: String(req.body.intitule).trim(),
    classes: classes.map((c) => c.id),
    semestre: verifierChamps(
      { mode_evaluation: req.body.mode_evaluation || 'nr', semestre: req.body.semestre },
      classes
    ),
    mode_evaluation: req.body.mode_evaluation || 'nr',
  };
  if (!donnees.intitule) throw new HttpError(400, 'L’intitulé est obligatoire.');
  const id = await Matiere.creer(donnees);
  res.status(201).json(await Matiere.trouver(id));
};

exports.modifier = async (req, res) => {
  const actuelle = await matiereOu404(req.params.id);
  const idsClasses = req.body.classes === undefined ? actuelle.classes_ids : lireClasses(req.body.classes);
  const classes = await partagerMatiereL1(await classesOuErreur(idsClasses));
  const donnees = {
    intitule: req.body.intitule !== undefined ? String(req.body.intitule).trim() : actuelle.intitule,
    classes: classes.map((c) => c.id),
    semestre: verifierChamps(
      {
        mode_evaluation: req.body.mode_evaluation || actuelle.mode_evaluation,
        semestre: req.body.semestre ?? actuelle.semestre,
      },
      classes
    ),
    mode_evaluation: req.body.mode_evaluation || actuelle.mode_evaluation,
  };
  if (!donnees.intitule) throw new HttpError(400, 'L’intitulé est obligatoire.');

  const anciennes = [...(actuelle.classes_ids || [])].map(Number).sort((a, b) => a - b);
  const nouvelles = [...donnees.classes].sort((a, b) => a - b);
  const affectationChangee = JSON.stringify(anciennes) !== JSON.stringify(nouvelles);
  if ((affectationChangee || donnees.semestre !== actuelle.semestre) && (await Matiere.nombreExamens(actuelle.id)) > 0) {
    throw new HttpError(409, 'Les classes et la session ne peuvent plus changer après la planification d’examens.');
  }
  await Matiere.modifier(actuelle.id, donnees);
  res.json(await Matiere.trouver(actuelle.id));
};

exports.supprimer = async (req, res) => {
  const m = await matiereOu404(req.params.id);
  if ((await Matiere.nombreExamens(m.id)) > 0) {
    throw new HttpError(409, 'Des examens utilisent cette matière : suppression impossible.');
  }
  await Matiere.supprimer(m.id);
  res.json({ message: 'Matière supprimée.' });
};
