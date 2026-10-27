const Salle = require('../models/Salle');
const HttpError = require('../utils/HttpError');
const { entier, requis } = require('../utils/valider');

function lireCapacite(valeur) {
  const n = Number(valeur);
  if (!Number.isInteger(n) || n <= 0) {
    throw new HttpError(400, 'La capacité doit être un entier supérieur à 0.');
  }
  return n;
}

async function salleOu404(id) {
  const s = await Salle.trouver(entier(id, 'id'));
  if (!s) throw new HttpError(404, 'Salle introuvable.');
  return s;
}

// ---------- Salles ----------
exports.lister = async (req, res) => {
  res.json(await Salle.lister());
};

exports.detail = async (req, res) => {
  res.json(await salleOu404(req.params.id));
};

exports.creer = async (req, res) => {
  requis(req.body, ['nom', 'capacite']);
  const salle = await Salle.creer({
    nom: String(req.body.nom).trim(),
    capacite: lireCapacite(req.body.capacite),
  });
  res.status(201).json(salle);
};

exports.modifier = async (req, res) => {
  const actuelle = await salleOu404(req.params.id);
  const capacite = req.body.capacite !== undefined ? lireCapacite(req.body.capacite) : actuelle.capacite;
  const max = await Salle.effectifMaxAffecte(actuelle.id);
  if (capacite < max) {
    throw new HttpError(
      409,
      `Une classe affectée à cette salle compte ${max} étudiants : la capacité ne peut pas descendre en dessous.`
    );
  }
  const salle = await Salle.modifier(actuelle.id, {
    nom: req.body.nom ? String(req.body.nom).trim() : actuelle.nom,
    capacite,
  });
  res.json(salle);
};

exports.supprimer = async (req, res) => {
  const s = await salleOu404(req.params.id);
  await Salle.supprimer(s.id);
  res.json({ message: 'Salle supprimée.' });
};

// ---------- Affectations (classe -> salle + surveillants) ----------
function lireSurveillants(valeur) {
  if (!Array.isArray(valeur) || valeur.length === 0) {
    throw new HttpError(400, 'Au moins un surveillant est requis.');
  }
  const ids = valeur.map((v) => entier(v, 'surveillant'));
  return [...new Set(ids)];
}

async function verifierCapacite(salle, classeId) {
  const effectif = await Salle.effectifClasse(classeId);
  if (effectif > salle.capacite) {
    throw new HttpError(
      400,
      `L'effectif de la classe (${effectif}) dépasse la capacité de la salle (${salle.capacite}).`
    );
  }
}

exports.listerAffectations = async (req, res) => {
  res.json(await Salle.listerAffectations());
};

exports.creerAffectation = async (req, res) => {
  requis(req.body, ['salle_id', 'classe_id']);
  const salleId = entier(req.body.salle_id, 'salle_id');
  const classeId = entier(req.body.classe_id, 'classe_id');
  const surveillants = lireSurveillants(req.body.surveillants);

  const salle = await Salle.trouver(salleId);
  if (!salle) throw new HttpError(404, 'Salle introuvable.');
  if (!(await Salle.classeExiste(classeId))) throw new HttpError(404, 'Classe introuvable.');
  if (await Salle.affectationDeClasse(classeId)) {
    throw new HttpError(409, 'Cette classe est déjà affectée à une salle.');
  }
  if (await Salle.niveauDejaAffecte(salleId, classeId)) {
    throw new HttpError(409, 'Une classe du même niveau est déjà affectée à cette salle. Chaque groupe doit avoir une salle différente.');
  }
  await verifierCapacite(salle, classeId);

  const id = await Salle.creerAffectation({ salle_id: salleId, classe_id: classeId, surveillants });
  res.status(201).json(await Salle.trouverAffectation(id));
};

exports.modifierAffectation = async (req, res) => {
  const id = entier(req.params.id, 'id');
  const actuelle = await Salle.trouverAffectation(id);
  if (!actuelle) throw new HttpError(404, 'Affectation introuvable.');

  if (await Salle.nombreExamensClasse(actuelle.classe_id)) {
    throw new HttpError(409, "Des examens sont déjà planifiés pour cette classe : supprimez-les d'abord.");
  }
  const salleId = req.body.salle_id ? entier(req.body.salle_id, 'salle_id') : actuelle.salle_id;
  const surveillants = req.body.surveillants
    ? lireSurveillants(req.body.surveillants)
    : actuelle.surveillants.map((s) => s.id);

  const salle = await Salle.trouver(salleId);
  if (!salle) throw new HttpError(404, 'Salle introuvable.');
  if (salleId !== actuelle.salle_id && await Salle.niveauDejaAffecte(salleId, actuelle.classe_id, id)) {
    throw new HttpError(409, 'Une classe du même niveau est déjà affectée à cette salle. Chaque groupe doit avoir une salle différente.');
  }
  await verifierCapacite(salle, actuelle.classe_id);

  await Salle.modifierAffectation(id, { salle_id: salleId, surveillants });
  res.json(await Salle.trouverAffectation(id));
};

exports.supprimerAffectation = async (req, res) => {
  const id = entier(req.params.id, 'id');
  const actuelle = await Salle.trouverAffectation(id);
  if (!actuelle) throw new HttpError(404, 'Affectation introuvable.');
  if (await Salle.nombreExamensClasse(actuelle.classe_id)) {
    throw new HttpError(409, "Des examens sont déjà planifiés pour cette classe : supprimez-les d'abord.");
  }
  await Salle.supprimerAffectation(id);
  res.json({ message: 'Affectation supprimée.' });
};