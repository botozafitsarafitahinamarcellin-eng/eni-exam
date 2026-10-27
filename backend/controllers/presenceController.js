const Presence = require('../models/Presence');
const Examen = require('../models/Examen');
const HttpError = require('../utils/HttpError');
const phase = require('../utils/phase');
const { entier, requis } = require('../utils/valider');

async function examenOu404(id) {
  const x = await Examen.trouver(entier(id, 'examen_id'));
  if (!x) throw new HttpError(404, 'Examen introuvable.');
  return x;
}

async function resume(examen) {
  const effectif = await Presence.effectif(examen);
  const presents = await Presence.compterPresents(examen);
  return {
    examen,
    phase: phase(examen),
    effectif,
    presents,
    pourcentage: effectif ? Math.round((presents * 100) / effectif) : 0,
  };
}

async function cartesDirect({ date, anneeId, classeId }) {
  const examens = await Examen.lister({
    du: date,
    au: date,
    classe_id: classeId,
    annee_id: anneeId,
    vue_directe: true,
  });
  const cartes = [];
  for (const examen of examens) {
    const carte = await resume(examen);
    carte.derniers = await Presence.derniers(examen, 5);
    cartes.push(carte);
  }
  return cartes;
}

// Vue en direct : une carte par examen du jour
exports.direct = async (req, res) => {
  const date = req.query.date || new Date().toLocaleDateString('sv-SE');
  res.json(await cartesDirect({
    date,
    anneeId: req.query.annee_id,
    classeId: req.query.classe_id,
  }));
};

// Flux SSE : transmet les changements d'examens et de présences sans requête du navigateur.
exports.directFlux = async (req, res) => {
  const date = req.query.date;
  const anneeId = req.query.annee_id;
  const classeId = req.query.classe_id;
  res.set({
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'Content-Type': 'text/event-stream; charset=utf-8',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();

  let actif = true;
  let enCours = false;
  let dernierInstantane = '';
  const envoyer = async () => {
    if (!actif || enCours) return;
    enCours = true;
    try {
      const cartes = await cartesDirect({
        date: date || new Date().toLocaleDateString('sv-SE'),
        anneeId,
        classeId,
      });
      const instantane = JSON.stringify(cartes);
      if (instantane !== dernierInstantane) {
        res.write(`data: ${instantane}\n\n`);
        dernierInstantane = instantane;
      } else {
        res.write(': keep-alive\n\n');
      }
    } catch (e) {
      console.error('Échec de la diffusion des notifications en direct.', e);
      res.write(`event: error\ndata: ${JSON.stringify({ erreur: 'Les notifications ne peuvent pas être actualisées.' })}\n\n`);
    } finally {
      enCours = false;
    }
  };

  const intervalle = setInterval(envoyer, 2000);
  res.on('close', () => {
    actif = false;
    clearInterval(intervalle);
  });
  await envoyer();
};

// Détail d'un examen : liste complète des étudiants et de leur présence
exports.detailExamen = async (req, res) => {
  const examen = await examenOu404(req.params.id);
  const carte = await resume(examen);
  carte.liste = await Presence.liste(examen);
  res.json(carte);
};

// Appelée par la caméra quand un visage est reconnu
exports.reconnaissance = async (req, res) => {
  requis(req.body, ['examen_id', 'etudiant_id']);
  const examen = await examenOu404(req.body.examen_id);
  const etudiantId = entier(req.body.etudiant_id, 'etudiant_id');

  const etat = phase(examen);
  if (etat === 'a_venir') throw new HttpError(409, "L'examen n'a pas encore commencé.");
  if (etat !== 'en_cours' && etat !== 'cloture') {
    throw new HttpError(409, "La période de pointage est terminée. La présence ne peut plus être enregistrée.");
  }

  const etudiant = await Presence.etudiantAdmis(etudiantId, examen);
  if (!etudiant) throw new HttpError(404, "Cet étudiant n'est pas admissible dans la salle de cet examen.");

  const ligne = await Presence.marquerFaciale(examen.id, etudiantId);
  if (!ligne) return res.json({ deja_present: true, etudiant });
  res.status(201).json({ deja_present: false, etudiant, heure_arrivee: ligne.heure_arrivee });
};

// Correction manuelle par l'administrateur
exports.manuelle = async (req, res) => {
  requis(req.body, ['examen_id', 'etudiant_id']);
  if (typeof req.body.present !== 'boolean') {
    throw new HttpError(400, "Le champ 'present' doit être vrai ou faux.");
  }
  const examen = await examenOu404(req.body.examen_id);
  const etat = phase(examen);
  if (etat !== 'en_cours' && etat !== 'cloture') {
    throw new HttpError(409, 'La période de pointage est clôturée. La présence ne peut plus être modifiée.');
  }
  const etudiantId = entier(req.body.etudiant_id, 'etudiant_id');
  const etudiant = await Presence.etudiantAdmis(etudiantId, examen);
  if (!etudiant) throw new HttpError(404, "Cet étudiant n'est pas admissible dans la salle de cet examen.");
  const ligne = await Presence.marquerManuelle(examen.id, etudiantId, req.body.present);
  res.json({ etudiant, present: ligne.present, methode: ligne.methode });
};

// Liste de rattrapage : absents d'une session
exports.absents = async (req, res) => {
  const sessionId = entier(req.query.session_id, 'session_id');
  res.json(await Presence.absentsDeSession(sessionId));
};