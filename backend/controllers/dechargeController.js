const Decharge = require('../models/Decharge');
const Examen = require('../models/Examen');
const HttpError = require('../utils/HttpError');
const phase = require('../utils/phase');
const { entier, requis } = require('../utils/valider');

async function examenOu404(id) {
  const x = await Examen.trouver(entier(id, 'id'));
  if (!x) throw new HttpError(404, 'Examen introuvable.');
  return x;
}

// Plan : un paquet par juré (copies réparties équitablement), puis remise et retour de l'enseignant
async function construirePlan(examen) {
  const jures = await Decharge.jures(examen.classe_id);
  if (!jures.length) throw new HttpError(409, "Aucun surveillant n'est affecté à cette classe.");
  const presents = await Decharge.presents(examen.id);
  const base = Math.floor(presents / jures.length);
  const reste = presents % jures.length;

  const etapes = jures.map((j, i) => ({
    ordre: i + 1,
    etape: 'depot',
    surveillant_id: j.id,
    signataire: j.nom,
    copies_attendues: base + (i < reste ? 1 : 0),
  }));
  etapes.push({
    ordre: jures.length + 1,
    etape: 'remise',
    enseignant_id: examen.enseignant_id,
    signataire: examen.enseignant,
    copies_attendues: presents,
  });
  etapes.push({
    ordre: jures.length + 2,
    etape: 'retour',
    enseignant_id: examen.enseignant_id,
    signataire: examen.enseignant,
    copies_attendues: presents,
  });
  return { presents, etapes };
}

function fusionner(plan, signees) {
  const parOrdre = new Map(signees.map((s) => [s.ordre, s]));
  let prochaine = null;
  const etapes = plan.etapes.map((e) => {
    const s = parOrdre.get(e.ordre);
    if (s) {
      return {
        ...e,
        etat: 'signee',
        copies_attendues: s.copies_attendues,
        copies_comptees: s.copies_comptees,
        ecart: s.copies_comptees - s.copies_attendues,
        signe_le: s.signe_le,
        signature: s.signature,
      };
    }
    if (prochaine === null) prochaine = e.ordre;
    return { ...e, etat: e.ordre === prochaine ? 'a_signer' : 'en_attente' };
  });
  return { etapes, prochaine_ordre: prochaine, terminee: prochaine === null };
}

exports.detail = async (req, res) => {
  const examen = await examenOu404(req.params.id);
  const plan = await construirePlan(examen);
  const signees = await Decharge.signees(examen.id);
  res.json({
    examen: {
      id: examen.id,
      matiere: examen.matiere,
      classe: `${examen.niveau} ${examen.parcours} ${examen.groupe}`,
      salle: examen.salle,
      date_examen: examen.date_examen,
      phase: phase(examen),
    },
    presents: plan.presents,
    ...fusionner(plan, signees),
  });
};

exports.signer = async (req, res) => {
  const examen = await examenOu404(req.params.id);
  if (phase(examen) !== 'terminee') {
    throw new HttpError(409, "La décharge n'est possible qu'une fois l'examen terminé et la présence clôturée.");
  }
  const plan = await construirePlan(examen);
  if (plan.presents === 0) throw new HttpError(409, 'Aucun étudiant présent : rien à décharger.');

  const signees = await Decharge.signees(examen.id);
  const { prochaine_ordre } = fusionner(plan, signees);
  if (prochaine_ordre === null) throw new HttpError(409, 'Toutes les décharges sont déjà signées.');

  requis(req.body, ['ordre', 'copies_comptees', 'signature']);
  const ordre = entier(req.body.ordre, 'ordre');
  if (ordre !== prochaine_ordre) {
    throw new HttpError(409, `L'étape ${prochaine_ordre} doit être signée en premier.`);
  }
  const comptees = entier(req.body.copies_comptees, 'copies_comptees');

  const signature = String(req.body.signature);
  if (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(signature) || signature.length < 200) {
    throw new HttpError(400, 'Une signature manuscrite est requise.');
  }

  const etape = plan.etapes.find((e) => e.ordre === ordre);
  await Decharge.ajouter({
    examen_id: examen.id,
    ordre,
    etape: etape.etape,
    surveillant_id: etape.surveillant_id || null,
    enseignant_id: etape.enseignant_id || null,
    copies_attendues: etape.copies_attendues,
    copies_comptees: comptees,
    signature,
  });

  const ecart = comptees - etape.copies_attendues;
  res.status(201).json({
    message: 'Décharge signée.',
    etape: etape.etape,
    signataire: etape.signataire,
    copies_attendues: etape.copies_attendues,
    copies_comptees: comptees,
    ecart,
    alerte: ecart === 0 ? null : ecart < 0 ? `${-ecart} copie(s) manquante(s)` : `${ecart} copie(s) en trop`,
  });
};