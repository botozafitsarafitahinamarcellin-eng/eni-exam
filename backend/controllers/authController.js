    const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const Utilisateur = require('../models/Utilisateur');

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
      return res.status(401).json({ erreur: 'Identifiant, mot de passe ou espace incorrect.' });
    }
    const token = jwt.sign(
      { id: u.id, role: u.role, nom: u.nom },
      process.env.JWT_SECRET,
      { expiresIn: '8h' }
    );
    res.json({ token, utilisateur: { id: u.id, nom: u.nom, role: u.role } });
  } catch (err) {
    res.status(500).json({ erreur: err.message });
  }
};

exports.moi = (req, res) => {
  res.json({ utilisateur: req.utilisateur });
};