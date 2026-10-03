const Matiere = require('../models/Matiere');
const HttpError = require('../utils/HttpError');
const { entier, requis } = require('../utils/valider');
const { NIVEAUX, PARCOURS, MODES } = require('../utils/constantes');

function verifierChamps({ niveau, parcours, mode_evaluation }) {
  if (!NIVEAUX.includes(niveau)) throw new HttpError(400, `Niveau invalide (${NIVEAUX.join(', ')}).`);
  if (!PARCOURS.includes(parcours)) throw new HttpError(400, `Parcours invalide (${PARCOURS.join(', ')}).`);
  if (!MODES.includes(mode_evaluation)) {
    throw new HttpError(400, "Mode d'évaluation invalide (nr : normale + rattrapage, np : normale + projet).");
  }
}

function lireEnseignants(valeur) {
  if (valeur === undefined) return undefined;
  if (!Array.isArray(valeur)) throw new HttpError(400, 'La liste des enseignants est invalide.');
  return [...new Set(valeur.map((v) => entier(v, 'enseignant')))];
}

async function verifierEnseignants(ids) {
  if (ids && ids.length && (await Matiere.compterEnseignants(ids)) !== ids.length) {
    throw new HttpError(404, 'Un des enseignants est introuvable.');
  }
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
  requis(req.body, ['intitule', 'niveau', 'parcours']);
  const donnees = {
    intitule: String(req.body.intitule).trim(),
    niveau: req.body.niveau,
    parcours: req.body.parcours,
    mode_evaluation: req.body.mode_evaluation || 'nr',
    enseignants: lireEnseignants(req.body.enseignants) || [],
  };
  verifierChamps(donnees);
  await verifierEnseignants(donnees.enseignants);
  const id = await Matiere.creer(donnees);
  res.status(201).json(await Matiere.trouver(id));
};

exports.modifier = async (req, res) => {
  const actuelle = await matiereOu404(req.params.id);
  const donnees = {
    intitule: req.body.intitule ? String(req.body.intitule).trim() : actuelle.intitule,
    niveau: req.body.niveau || actuelle.niveau,
    parcours: req.body.parcours || actuelle.parcours,
    mode_evaluation: req.body.mode_evaluation || actuelle.mode_evaluation,
    enseignants: lireEnseignants(req.body.enseignants),
  };
  verifierChamps(donnees);
  await verifierEnseignants(donnees.enseignants);

  const classeChange = donnees.niveau !== actuelle.niveau || donnees.parcours !== actuelle.parcours;
  if (classeChange && (await Matiere.nombreExamens(actuelle.id)) > 0) {
    throw new HttpError(409, 'Des examens utilisent cette matière : le niveau et le parcours ne peuvent plus changer.');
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