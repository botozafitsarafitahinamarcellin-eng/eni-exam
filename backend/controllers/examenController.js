const Examen = require('../models/Examen');
const HttpError = require('../utils/HttpError');
const { entier, requis } = require('../utils/valider');

function decrire(c) {
  const motifs = [];
  if (c.salle) motifs.push('salle déjà occupée');
  if (c.enseignant) motifs.push('correcteur déjà pris');
  if (c.classe) motifs.push('la classe a déjà un examen');
  if (c.surveillant) motifs.push('un surveillant est déjà pris');
  return `${motifs.join(', ')} : ${c.matiere} (${c.niveau} ${c.parcours} ${c.groupe}) de ${c.heure_debut} à ${c.heure_fin}`;
}

// Valide les données et applique toutes les règles du planning
async function preparer(body, ignorerId = null) {
  requis(body, ['date_examen', 'heure_debut', 'heure_fin', 'matiere_id', 'classe_id']);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date_examen)) {
    throw new HttpError(400, 'Date invalide (format AAAA-MM-JJ).');
  }
  const heureOk = (h) => /^([01]\d|2[0-3]):[0-5]\d$/.test(h);
  if (!heureOk(body.heure_debut) || !heureOk(body.heure_fin)) {
    throw new HttpError(400, 'Heure invalide (format HH:MM).');
  }
  if (body.heure_fin <= body.heure_debut) {
    throw new HttpError(400, "L'heure de fin doit être après l'heure de début.");
  }

  const matiere_id = entier(body.matiere_id, 'matiere_id');
  const classe_id = entier(body.classe_id, 'classe_id');

  const contexte = await Examen.contexteClasse(classe_id);
  if (!contexte) throw new HttpError(400, "Cette classe n'est pas encore affectée à une salle.");

  if (!(await Examen.matierePourClasse(matiere_id, classe_id, body.session_id))) {
    throw new HttpError(400, "Cette matière n'est pas définie pour le niveau et le parcours de la classe.");
  }

  const correcteurs = await Examen.correcteurs(matiere_id);
  let enseignant_id;
  if (body.enseignant_id) {
    enseignant_id = entier(body.enseignant_id, 'enseignant_id');
    if (!correcteurs.includes(enseignant_id)) {
      throw new HttpError(400, "Cet enseignant n'est pas lié à cette matière.");
    }
  } else {
    if (!correcteurs.length) throw new HttpError(400, "Aucun enseignant n'est défini pour cette matière.");
    enseignant_id = correcteurs[0];
  }

  const conflits = await Examen.conflits({
    date: body.date_examen,
    debut: body.heure_debut,
    fin: body.heure_fin,
    salle_id: contexte.salle_id,
    enseignant_id,
    classe_id,
    surveillants: contexte.surveillants,
    ignorerId,
  });
  if (conflits.length) {
    throw new HttpError(409, 'Conflit de planning.', conflits.map(decrire));
  }

  return {
    session_id: body.session_id ? entier(body.session_id, 'session_id') : null,
    date_examen: body.date_examen,
    heure_debut: body.heure_debut,
    heure_fin: body.heure_fin,
    matiere_id,
    classe_id,
    salle_id: contexte.salle_id,
    enseignant_id,
  };
}

async function examenOu404(id) {
  const x = await Examen.trouver(entier(id, 'id'));
  if (!x) throw new HttpError(404, 'Examen introuvable.');
  return x;
}

function verifierNonVerrouille(examen) {
  if (examen.affichage) {
    throw new HttpError(409, "Les notes de cet examen sont affichées : l'examen est verrouillé.");
  }
}

exports.lister = async (req, res) => {
  res.json(await Examen.lister(req.query));
};

exports.detail = async (req, res) => {
  res.json(await examenOu404(req.params.id));
};

exports.creer = async (req, res) => {
  const donnees = await preparer(req.body);
  const id = await Examen.creer(donnees);
  res.status(201).json(await Examen.trouver(id));
};

exports.modifier = async (req, res) => {
  const actuel = await examenOu404(req.params.id);
  verifierNonVerrouille(actuel);
  const fusion = {
    date_examen: actuel.date_examen,
    heure_debut: actuel.heure_debut,
    heure_fin: actuel.heure_fin,
    matiere_id: actuel.matiere_id,
    classe_id: actuel.classe_id,
    session_id: actuel.session_id,
    ...req.body,
  };
  const donnees = await preparer(fusion, actuel.id);
  await Examen.modifier(actuel.id, donnees);
  res.json(await Examen.trouver(actuel.id));
};

exports.supprimer = async (req, res) => {
  const actuel = await examenOu404(req.params.id);
  verifierNonVerrouille(actuel);
  await Examen.supprimer(actuel.id);
  res.json({ message: 'Examen supprimé.' });
};