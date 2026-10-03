const MINUTES_CLOTURE = 20;

// Phase d'un examen : a_venir, en_cours, cloture (présence encore ouverte 20 min), terminee
module.exports = function phase(examen, maintenant = new Date()) {
  const debut = new Date(`${examen.date_examen}T${examen.heure_debut}:00`);
  const fin = new Date(`${examen.date_examen}T${examen.heure_fin}:00`);
  const cloture = new Date(fin.getTime() + MINUTES_CLOTURE * 60000);
  if (maintenant < debut) return 'a_venir';
  if (maintenant <= fin) return 'en_cours';
  if (maintenant <= cloture) return 'cloture';
  return 'terminee';
};