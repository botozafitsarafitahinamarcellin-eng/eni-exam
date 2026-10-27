const Etudiant = require('../models/Etudiant');
const HttpError = require('../utils/HttpError');
const { entier, requis } = require('../utils/valider');

const NIVEAUX = ['L1', 'L2', 'L3', 'M1', 'M2'];
const GROUPES = ['G1', 'G2'];

async function resoudreClasse(body) {
  if (body.classe_id) return entier(body.classe_id, 'classe_id');
  requis(body, ['niveau', 'parcours', 'groupe']);
  if (!NIVEAUX.includes(body.niveau)) throw new HttpError(400, 'Niveau invalide.');
  if (!GROUPES.includes(body.groupe)) throw new HttpError(400, 'Groupe invalide.');
  return Etudiant.trouverOuCreerClasse(body);
}

async function chargerOu404(id) {
  const e = await Etudiant.trouver(entier(id, 'id'));
  if (!e) throw new HttpError(404, 'Étudiant introuvable.');
  return e;
}

exports.lister = async (req, res) => {
  res.json(await Etudiant.lister(req.query));
};

exports.detail = async (req, res) => {
  res.json(await chargerOu404(req.params.id));
};

exports.creer = async (req, res) => {
  requis(req.body, ['matricule', 'nom']);
  const classe_id = await resoudreClasse(req.body);
  const id = await Etudiant.creer({
    matricule: String(req.body.matricule).trim(),
    nom: String(req.body.nom).trim(),
    classe_id,
  });
  res.status(201).json(await Etudiant.trouver(id));
};

exports.modifier = async (req, res) => {
  const actuel = await chargerOu404(req.params.id);
  const aClasse = req.body.classe_id || req.body.niveau || req.body.parcours || req.body.groupe;
  const classe_id = aClasse
    ? await resoudreClasse({
        classe_id: req.body.classe_id,
        niveau: req.body.niveau || actuel.niveau,
        parcours: req.body.parcours || actuel.parcours,
        groupe: req.body.groupe || actuel.groupe,
      })
    : actuel.classe_id;
  await Etudiant.modifier(actuel.id, {
    matricule: req.body.matricule ? String(req.body.matricule).trim() : actuel.matricule,
    nom: req.body.nom ? String(req.body.nom).trim() : actuel.nom,
    classe_id,
  });
  res.json(await Etudiant.trouver(actuel.id));
};

exports.supprimer = async (req, res) => {
  const e = await chargerOu404(req.params.id);
  await Etudiant.supprimer(e.id);
  res.json({ message: 'Étudiant supprimé.' });
};

// Enrôlement facial : 3 à 5 descripteurs (128 valeurs) + consentement obligatoire
exports.enroler = async (req, res) => {
  const e = await chargerOu404(req.params.id);
  const { descripteurs, consentement, photo_faciale: photoFaciale } = req.body;
  if (consentement !== true) {
    throw new HttpError(400, "Le consentement de l'étudiant est obligatoire.");
  }
  if (!Array.isArray(descripteurs) || descripteurs.length < 3 || descripteurs.length > 5) {
    throw new HttpError(400, 'Il faut entre 3 et 5 images.');
  }
  const valide = (d) => Array.isArray(d) && d.length === 128 && d.every(Number.isFinite);
  if (!descripteurs.every(valide)) {
    throw new HttpError(400, 'Descripteur de visage invalide (128 valeurs attendues).');
  }
  if (
    typeof photoFaciale !== 'string' ||
    !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photoFaciale) ||
    photoFaciale.length > 300_000
  ) {
    throw new HttpError(400, 'La photo du visage est absente ou invalide.');
  }
  await Etudiant.enregistrerEmpreintes(e.id, descripteurs, photoFaciale);
  res.json({ message: 'Enrôlement enregistré.', images: descripteurs.length });
};

// Empreintes d'une classe, utilisées par la vue en direct pour reconnaître les visages
exports.empreintes = async (req, res) => {
  if (req.query.examen_id) {
    const examenId = entier(req.query.examen_id, 'examen_id');
    res.json(await Etudiant.empreintesParExamen(examenId));
    return;
  }
  const classeId = entier(req.query.classe_id, 'classe_id');
  res.json(await Etudiant.empreintesParClasse(classeId));
};

exports.photos = async (req, res) => {
  const anneeId = entier(req.query.annee_id, 'annee_id');
  res.json(await Etudiant.photosFaciales(anneeId));
};