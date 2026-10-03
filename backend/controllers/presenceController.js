const Presence = require('../models/Presence');
const Examen = require('../models/Examen');
const HttpError = require('../utils/HttpError');
const phase = require('../utils/phase');
const { entier, requis } = require('../utils/valider');

async function examenOu404(id) {
  const x = await Examen.trouver(entier(id, 'examen_id'));
  if (!x) throw new HttpError(404, 'Examen introuvable.');
  return x;
}

async function resume(examen) {
  const effectif = await Presence.effectif(examen.classe_id);
  const presents = await Presence.compterPresents(examen.id);
  return {
    examen,
    phase: phase(examen),
    effectif,
    presents,
    pourcentage: effectif ? Math.round((presents * 100) / effectif) : 0,
  };
}

// Vue en direct : une carte par examen du jour
exports.direct = async (req, res) => {
  const date = req.query.date || new Date().toLocaleDateString('sv-SE');
  const examens = await Examen.lister({ du: date, au: date, classe_id: req.query.classe_id });
  const cartes = [];
  for (const x of examens) {
    const carte = await resume(x);
    carte.derniers = await Presence.derniers(x.id, 5);
    cartes.push(carte);
  }
  res.json(cartes);
};

// Détail d'un examen : liste complète des étudiants et de leur présence
exports.detailExamen = async (req, res) => {
  const examen = await examenOu404(req.params.id);
  const carte = await resume(examen);
  carte.liste = await Presence.liste(examen.id, examen.classe_id);
  res.json(carte);
};

// Appelée par la caméra quand un visage est reconnu
exports.reconnaissance = async (req, res) => {
  requis(req.body, ['examen_id', 'etudiant_id']);
  const examen = await examenOu404(req.body.examen_id);
  const etudiantId = entier(req.body.etudiant_id, 'etudiant_id');

  const etat = phase(examen);
  if (etat === 'a_venir') throw new HttpError(409, "L'examen n'a pas encore commencé.");
  if (etat === 'terminee') throw new HttpError(409, 'La présence est clôturée pour cet examen.');

  const etudiant = await Presence.etudiantDeClasse(etudiantId, examen.classe_id);
  if (!etudiant) throw new HttpError(404, 'Cet étudiant ne fait pas partie de la classe de cet examen.');

  const ligne = await Presence.marquerFaciale(examen.id, etudiantId);
  if (!ligne) return res.json({ deja_present: true, etudiant });
  res.status(201).json({ deja_present: false, etudiant, heure_arrivee: ligne.heure_arrivee });
};

// Correction manuelle par l'administrateur
exports.manuelle = async (req, res) => {
  requis(req.body, ['examen_id', 'etudiant_id']);
  if (typeof req.body.present !== 'boolean') {
    throw new HttpError(400, "Le champ 'present' doit être vrai ou faux.");
  }
  const examen = await examenOu404(req.body.examen_id);
  const etudiantId = entier(req.body.etudiant_id, 'etudiant_id');
  const etudiant = await Presence.etudiantDeClasse(etudiantId, examen.classe_id);
  if (!etudiant) throw new HttpError(404, 'Cet étudiant ne fait pas partie de la classe de cet examen.');
  const ligne = await Presence.marquerManuelle(examen.id, etudiantId, req.body.present);
  res.json({ etudiant, present: ligne.present, methode: ligne.methode });
};

// Liste de rattrapage : absents d'une session
exports.absents = async (req, res) => {
  const sessionId = entier(req.query.session_id, 'session_id');
  res.json(await Presence.absentsDeSession(sessionId));
};