// Transmet automatiquement les erreurs des fonctions async au gestionnaire d'erreurs
module.exports = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);