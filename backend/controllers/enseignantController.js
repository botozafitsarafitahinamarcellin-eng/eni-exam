const Enseignant = require('../models/Enseignant');
const HttpError = require('../utils/HttpError');
const { entier, requis } = require('../utils/valider');

function lireMatieres(valeur) {
  if (valeur === undefined) return undefined;
  if (!Array.isArray(valeur)) throw new HttpError(400, 'La liste des matières est invalide.');
  return [...new Set(valeur.map((v) => entier(v, 'matière')))];
}

async function verifierMatieres(ids) {
  if (ids && ids.length && (await Enseignant.compterMatieres(ids)) !== ids.length) {
    throw new HttpError(404, 'Une des matières est introuvable.');
  }
}

// Niveau et parcours se déduisent des matières enseignées
function enrichir(e) {
  return {
    ...e,
    niveaux: [...new Set(e.matieres.flatMap((m) => m.classes.map((c) => c.niveau)))],
    parcours: [...new Set(e.matieres.flatMap((m) => m.classes.map((c) => c.parcours)))],
  };
}

async function enseignantOu404(id) {
  const e = await Enseignant.trouver(entier(id, 'id'));
  if (!e) throw new HttpError(404, 'Enseignant introuvable.');
  return e;
}

exports.lister = async (req, res) => {
  const liste = await Enseignant.lister(req.query);
  res.json(liste.map(enrichir));
};

exports.detail = async (req, res) => {
  res.json(enrichir(await enseignantOu404(req.params.id)));
};

exports.creer = async (req, res) => {
  requis(req.body, ['nom']);
  const titre = req.body.titre || 'Pr';
  if (!['Pr', 'Dr', 'Mr', 'Mme'].includes(titre)) {
    throw new HttpError(400, 'Le titre doit être Professeur, Docteur, Monsieur ou Madame.');
  }
  const matieres = lireMatieres(req.body.matieres) || [];
  await verifierMatieres(matieres);
  const id = await Enseignant.creer({
    titre,
    nom: String(req.body.nom).trim(),
    contact: req.body.contact ? String(req.body.contact).trim() : null,
    matieres,
  });
  res.status(201).json(enrichir(await Enseignant.trouver(id)));
};

exports.modifier = async (req, res) => {
  const actuel = await enseignantOu404(req.params.id);
  const matieres = lireMatieres(req.body.matieres);
  await verifierMatieres(matieres);
  const titre = req.body.titre ?? actuel.titre ?? 'Pr';
  if (!['Pr', 'Dr', 'Mr', 'Mme'].includes(titre)) {
    throw new HttpError(400, 'Le titre doit être Professeur, Docteur, Monsieur ou Madame.');
  }
  await Enseignant.modifier(actuel.id, {
    titre,
    nom: req.body.nom ? String(req.body.nom).trim() : actuel.nom,
    contact: req.body.contact !== undefined ? req.body.contact : actuel.contact,
    matieres,
  });
  res.json(enrichir(await Enseignant.trouver(actuel.id)));
};

exports.supprimer = async (req, res) => {
  const e = await enseignantOu404(req.params.id);
  if ((await Enseignant.nombreExamens(e.id)) > 0) {
    throw new HttpError(409, "Cet enseignant est correcteur d'examens : suppression impossible.");
  }
  await Enseignant.supprimer(e.id);
  res.json({ message: 'Enseignant supprimé.' });
};