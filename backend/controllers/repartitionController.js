const Repartition = require('../models/Repartition');

const echec = (res, e) => {
  console.error(e);
  res.status(e.statut || 500).json({ erreur: e.statut ? e.message : 'Erreur serveur.' });
};

// Année universitaire envoyée par le frontend (?annee_id=… ou dans le corps)
const anneeDe = (req) => {
  const n = Number(req.query.annee_id ?? req.body?.annee_id);
  return Number.isInteger(n) && n > 0 ? n : null;
};

exports.apercu = async (req, res) => {
  try {
    const anneeId = anneeDe(req);
    if (!anneeId) return res.status(400).json({ erreur: 'Choisis une année universitaire.' });
    res.json(await Repartition.apercu(anneeId));
  } catch (e) {
    echec(res, e);
  }
};

exports.repartir = async (req, res) => {
  try {
    const anneeId = anneeDe(req);
    if (!anneeId) return res.status(400).json({ erreur: 'Choisis une année universitaire.' });
    res.json(await Repartition.repartirHasard({ annee_id: anneeId, tout: req.body?.tout === true }));
  } catch (e) {
    echec(res, e);
  }
};

exports.choisirSurveillants = async (req, res) => {
  try {
    const anneeId = anneeDe(req);
    const salleId = Number(req.params.id);
    const ids = req.body?.surveillant_ids;
    const responsableId = req.body?.responsable_id === null ? null : Number(req.body?.responsable_id);
    if (!anneeId) return res.status(400).json({ erreur: 'Choisis une année universitaire.' });
    if (!Number.isInteger(salleId) || salleId < 1) return res.status(400).json({ erreur: 'Salle invalide.' });
    if (!Array.isArray(ids) || ids.some((id) => !Number.isInteger(Number(id)) || Number(id) < 1)) {
      return res.status(400).json({ erreur: 'La liste des surveillants est invalide.' });
    }
    if (responsableId !== null && (!Number.isInteger(responsableId) || responsableId < 1)) {
      return res.status(400).json({ erreur: 'Le responsable de décharge est invalide.' });
    }
    const result = await Repartition.choisirSurveillants({
      annee_id: anneeId,
      salle_id: salleId,
      surveillant_ids: ids.map(Number),
      responsable_id: responsableId,
    });
    res.json(result);
  } catch (e) {
    echec(res, e);
  }
};

exports.plan = async (req, res) => {
  try {
    const plan = await Repartition.plan(req.params.id);
    if (!plan) return res.status(404).json({ erreur: 'Salle introuvable.' });
    res.json(plan);
  } catch (e) {
    echec(res, e);
  }
};

exports.recalculer = async (req, res) => {
  try {
    const salleId = Number(req.params.id);
    if (!Number.isInteger(salleId) || salleId < 1) {
      return res.status(400).json({ erreur: 'Salle invalide.' });
    }
    const resultat = await Repartition.recalculer(salleId);
    if (!resultat) return res.status(404).json({ erreur: 'Salle introuvable.' });
    res.json(resultat);
  } catch (e) {
    echec(res, e);
  }
};

exports.colonnes = async (req, res) => {
  try {
    const salleId = Number(req.params.id);
    const n = Number(req.body?.colonnes);
    if (!Number.isInteger(salleId) || salleId < 1) {
      return res.status(400).json({ erreur: 'Salle invalide.' });
    }
    if (!Number.isInteger(n) || n < 1 || n > 30) {
      return res.status(400).json({ erreur: 'Le nombre de colonnes doit être entre 1 et 30.' });
    }
    await Repartition.changerColonnes(salleId, n);
    res.json({ ok: true });
  } catch (e) {
    echec(res, e);
  }
};

exports.porte = async (req, res) => {
  try {
    const x = Number(req.body?.x);
    const y = Number(req.body?.y);
    const surBordVertical = (x === 0 || x === 100) && y >= 5 && y <= 95;
    const surBordHorizontal = (y === 0 || y === 100) && x >= 5 && x <= 95;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !(surBordVertical || surBordHorizontal)) {
      return res.status(400).json({ erreur: 'La porte doit être positionnée sur le bord extérieur de la salle.' });
    }
    await Repartition.changerPorte(req.params.id, x, y);
    res.json({ ok: true });
  } catch (e) {
    echec(res, e);
  }
};