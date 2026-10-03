const jwt = require('jsonwebtoken');

exports.verifierToken = (req, res, next) => {
  const entete = req.headers.authorization || '';
  const token = entete.startsWith('Bearer ') ? entete.slice(7) : null;
  if (!token) return res.status(401).json({ erreur: 'Connexion requise.' });
  try {
    req.utilisateur = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ erreur: 'Session expirée ou invalide.' });
  }
};

exports.exigerRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.utilisateur.role)) {
    return res.status(403).json({ erreur: 'Accès refusé pour ce rôle.' });
  }
  next();
};