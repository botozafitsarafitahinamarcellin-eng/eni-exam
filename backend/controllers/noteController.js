const Note = require('../models/Note');
const Examen = require('../models/Examen');
const HttpError = require('../utils/HttpError');
const { entier } = require('../utils/valider');

async function examenOu404(id) {
  const x = await Examen.trouver(entier(id, 'id'));
  if (!x) throw new HttpError(404, 'Examen introuvable.');
  return x;
}

const arrondir = (n) => Math.round(n * 100) / 100;

// nr : la note de rattrapage remplace la note normale ; np : moyenne examen + projet
function noteFinale(mode, l) {
  if (mode === 'nr') {
    if (l.note_rattrapage !== null) return l.note_rattrapage;
    return l.present && l.note_normale !== null ? l.note_normale : null;
  }
  if (l.present && l.note_normale !== null && l.note_projet !== null) {
    return arrondir((l.note_normale + l.note_projet) / 2);
  }
  return null;
}

function etatRattrapage(lignes) {
  if (!lignes.some((l) => l.note_rattrapage !== null)) return 'non_saisies';
  const concernes = lignes.filter((l) => l.note_normale !== null && l.note_normale < 10);
  return concernes.every((l) => l.note_rattrapage !== null) ? 'completes' : 'partielles';
}

exports.feuille = async (req, res) => {
  const examen = await examenOu404(req.params.id);
  const lignes = await Note.feuille(examen.id);
  const manquantes = lignes.filter((l) => l.present && l.note_normale === null).length;
  res.json({
    examen: {
      id: examen.id,
      matiere: examen.matiere,
      mode_evaluation: examen.mode_evaluation,
      classe: `${examen.niveau} ${examen.parcours} ${examen.groupe}`,
      correction: examen.correction,
      depouillement: examen.depouillement,
      transcription: examen.transcription,
      affichage: examen.affichage,
    },
    notes_manquantes: manquantes,
    etat_rattrapage: examen.mode_evaluation === 'nr' ? etatRattrapage(lignes) : null,
    etudiants: lignes.map((l) => ({
      ...l,
      statut: l.present ? 'present' : 'ABS',
      note_finale: noteFinale(examen.mode_evaluation, l),
    })),
  });
};

exports.saisir = async (req, res) => {
  const examen = await examenOu404(req.params.id);
  if (examen.affichage) {
    throw new HttpError(409, 'Notes affichées : la feuille est verrouillée.');
  }
  const etudiantId = entier(req.params.etudiantId, 'etudiantId');
  const type = req.body.type_epreuve || 'normale';
  if (!['normale', 'rattrapage', 'projet'].includes(type)) {
    throw new HttpError(400, "Type d'épreuve invalide.");
  }
  if (type === 'rattrapage' && examen.mode_evaluation !== 'nr') {
    throw new HttpError(400, "Cette matière n'a pas de rattrapage (évaluation normale + projet).");
  }
  if (type === 'projet' && examen.mode_evaluation !== 'np') {
    throw new HttpError(400, "Cette matière n'a pas de note de projet (évaluation normale + rattrapage).");
  }
  if (!(await Note.etudiantDeClasse(etudiantId, examen.classe_id))) {
    throw new HttpError(404, 'Cet étudiant ne fait pas partie de la classe de cet examen.');
  }
  if (type === 'normale' && !(await Note.estPresent(examen.id, etudiantId))) {
    throw new HttpError(409, 'Étudiant absent (ABS) : aucune note ne peut être saisie.');
  }

  const cle = { examen_id: examen.id, etudiant_id: etudiantId, type_epreuve: type };

  // Valeur vide : on efface la note
  if (req.body.valeur === null || req.body.valeur === '') {
    await Note.supprimer(cle);
    return res.json({ message: 'Note effacée.' });
  }
  const valeur = Number(req.body.valeur);
  if (!Number.isFinite(valeur) || valeur < 0 || valeur > 20) {
    throw new HttpError(400, 'La note doit être comprise entre 0 et 20.');
  }
  await Note.enregistrer({ ...cle, valeur: arrondir(valeur) });
  res.json({ message: 'Note enregistrée.', valeur: arrondir(valeur) });
};

// Étapes : correction, dépouillement, transcription, affichage (qui verrouille la feuille)
exports.etapes = async (req, res) => {
  const examen = await examenOu404(req.params.id);
  const champs = ['correction', 'depouillement', 'transcription', 'affichage'];
  const maj = {};
  for (const c of champs) {
    if (req.body[c] !== undefined) {
      if (typeof req.body[c] !== 'boolean') throw new HttpError(400, `${c} doit être vrai ou faux.`);
      maj[c] = req.body[c];
    }
  }
  if (!Object.keys(maj).length) throw new HttpError(400, 'Aucune étape à modifier.');

  if (examen.affichage) {
    const autres = Object.keys(maj).filter((k) => k !== 'affichage');
    if (autres.length || maj.affichage !== false) {
      throw new HttpError(409, "Feuille verrouillée : retirez d'abord l'affichage.");
    }
  }
  if (maj.affichage === true) {
    const manquantes = await Note.manquantes(examen.id);
    if (manquantes > 0) {
      throw new HttpError(409, `Impossible d'afficher : ${manquantes} note(s) manquante(s).`);
    }
  }
  await Note.majEtapes(examen.id, maj);
  const a = await Examen.trouver(examen.id);
  res.json({
    correction: a.correction,
    depouillement: a.depouillement,
    transcription: a.transcription,
    affichage: a.affichage,
  });
};