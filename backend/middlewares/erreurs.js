const CODES_PG = {
  '23505': [409, 'Cet élément existe déjà.'],
  '23503': [409, 'Référence invalide ou élément utilisé ailleurs.'],
  '23514': [400, 'Une valeur ne respecte pas les règles de la base.'],
  '23502': [400, 'Un champ obligatoire est manquant.'],
  '22P02': [400, 'Format de donnée invalide.'],
  '22007': [400, 'Date ou heure invalide.'],
};

exports.introuvable = (req, res) => {
  res.status(404).json({ erreur: 'Route introuvable.' });
};

exports.gestionnaire = (err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ erreur: 'JSON invalide.' });
  }
  if (err.status) {
    const corps = { erreur: err.message };
    if (err.details) corps.details = err.details;
    return res.status(err.status).json(corps);
  }
  if (err.constraint === 'decharges_immutables') {
    return res.status(409).json({
      erreur: 'Les décharges sont conservées et ne peuvent pas être supprimées.',
    });
  }
  const pg = CODES_PG[err.code];
  if (pg) return res.status(pg[0]).json({ erreur: pg[1] });
  console.error(err);
  res.status(500).json({ erreur: 'Erreur interne du serveur.' });
};