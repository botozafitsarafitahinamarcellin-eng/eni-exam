const Surveillant = require('../models/Surveillant');
const HttpError = require('../utils/HttpError');
const { entier, requis } = require('../utils/valider');

async function surveillantOu404(id) {
  const s = await Surveillant.trouver(entier(id, 'id'));
  if (!s) throw new HttpError(404, 'Surveillant introuvable.');
  return s;
}

exports.lister = async (req, res) => {
  res.json(await Surveillant.lister(req.query));
};

exports.detail = async (req, res) => {
  res.json(await surveillantOu404(req.params.id));
};

exports.creer = async (req, res) => {
  requis(req.body, ['nom']);
  const id = await Surveillant.creer({
    nom: String(req.body.nom).trim(),
    contact: req.body.contact ? String(req.body.contact).trim() : null,
  });
  res.status(201).json(await Surveillant.trouver(id));
};

exports.modifier = async (req, res) => {
  const actuel = await surveillantOu404(req.params.id);
  await Surveillant.modifier(actuel.id, {
    nom: req.body.nom ? String(req.body.nom).trim() : actuel.nom,
    contact: req.body.contact !== undefined ? req.body.contact : actuel.contact,
  });
  res.json(await Surveillant.trouver(actuel.id));
};

exports.supprimer = async (req, res) => {
  const s = await surveillantOu404(req.params.id);
  if (await Surveillant.estUtilise(s.id)) {
    throw new HttpError(409, 'Ce surveillant est affecté à une classe ou a signé une décharge : suppression impossible.');
  }
  await Surveillant.supprimer(s.id);
  res.json({ message: 'Surveillant supprimé.' });
};