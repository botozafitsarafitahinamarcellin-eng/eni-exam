const HttpError = require('./HttpError');

exports.entier = (valeur, nom) => {
  const n = Number(valeur);
  if (valeur === '' || valeur === null || !Number.isInteger(n) || n < 0) {
    throw new HttpError(400, `${nom} invalide.`);
  }
  return n;
};

exports.requis = (objet, champs) => {
  const manquants = champs.filter(
    (c) => objet[c] === undefined || objet[c] === null || objet[c] === ''
  );
  if (manquants.length) {
    throw new HttpError(400, `Champs manquants : ${manquants.join(', ')}.`);
  }
};