    const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const Utilisateur = require('../models/Utilisateur');
    const HttpError = require('../utils/HttpError');

exports.login = async (req, res) => {
  const { identifiant, mot_de_passe, role } = req.body;
  if (!identifiant || !mot_de_passe || !role) {
    return res.status(400).json({ erreur: 'Champs manquants.' });
  }
  try {
    const u = await Utilisateur.trouverParIdentifiant(identifiant);
    const ok =
      u && u.role === role && (await bcrypt.compare(mot_de_passe, u.mot_de_passe_hash));
    if (!ok) {
      return res.status(401).json({ erreur: 'Veuillez vérifier votre adresse e-mail et votre mot de passe.' });
    }
    const token = jwt.sign(
      { id: u.id, role: u.role, nom: u.nom },
      process.env.JWT_SECRET,
      { expiresIn: '8h' }
    );
    res.json({
      token,
      utilisateur: {
        id: u.id,
        identifiant: u.identifiant,
        nom: u.nom,
        role: u.role,
        photo_profil: u.photo_profil,
      },
    });
  } catch (err) {
    res.status(500).json({ erreur: err.message });
  }
};

exports.moi = async (req, res) => {
  const utilisateur = await Utilisateur.trouverParId(req.utilisateur.id);
  if (!utilisateur) throw new HttpError(404, 'Utilisateur introuvable.');
  const profil = {
    id: utilisateur.id,
    identifiant: utilisateur.identifiant,
    nom: utilisateur.nom,
    role: utilisateur.role,
    photo_profil: utilisateur.photo_profil,
  };
  res.json({ utilisateur: profil });
};

exports.modifierProfil = async (req, res) => {
  const utilisateur = await Utilisateur.trouverParId(req.utilisateur.id);
  if (!utilisateur) throw new HttpError(404, 'Utilisateur introuvable.');

  const corps = req.body && typeof req.body === 'object' ? req.body : {};
  const nom = typeof corps.nom === 'string' ? corps.nom.trim() : '';
  const identifiant = typeof corps.identifiant === 'string' ? corps.identifiant.trim() : '';
  if (nom.length < 2 || nom.length > 100) {
    throw new HttpError(400, 'Le nom doit contenir entre 2 et 100 caractères.');
  }
  if (identifiant.length < 3 || identifiant.length > 50) {
    throw new HttpError(400, "L'identifiant doit contenir entre 3 et 50 caractères.");
  }

  let hash;
  let photoProfil;
  if (corps.photo_profil !== undefined) {
    if (
      typeof corps.photo_profil !== 'string' ||
      corps.photo_profil.length > 700_000 ||
      !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(corps.photo_profil)
    ) {
      throw new HttpError(400, 'La photo de profil est invalide ou trop volumineuse.');
    }
    photoProfil = corps.photo_profil;
  }

  const nouveauMotDePasse = corps.nouveau_mot_de_passe;
  if (nouveauMotDePasse !== undefined && nouveauMotDePasse !== '') {
    if (typeof nouveauMotDePasse !== 'string' ||
        [...nouveauMotDePasse].length < 8 ||
        Buffer.byteLength(nouveauMotDePasse, 'utf8') > 72) {
      throw new HttpError(400, 'Le nouveau mot de passe doit contenir au moins 8 caractères et ne pas dépasser 72 octets.');
    }
    if (typeof corps.mot_de_passe_actuel !== 'string' ||
        !(await bcrypt.compare(corps.mot_de_passe_actuel, utilisateur.mot_de_passe_hash))) {
      throw new HttpError(400, 'Le mot de passe actuel est incorrect.');
    }
    hash = await bcrypt.hash(nouveauMotDePasse, 10);
  }

  try {
    const profil = await Utilisateur.modifierProfil(req.utilisateur.id, {
      identifiant,
      nom,
      hash,
      photo_profil: photoProfil,
    });
    res.json({ utilisateur: profil });
  } catch (erreur) {
    if (erreur.code === '23505') {
      throw new HttpError(409, "Cet identifiant est déjà utilisé.");
    }
    throw erreur;
  }
};