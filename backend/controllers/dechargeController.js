const Decharge = require('../models/Decharge');
const Examen = require('../models/Examen');
const HttpError = require('../utils/HttpError');
const phase = require('../utils/phase');
const { entier, requis } = require('../utils/valider');
const { estParcoursL1Commun } = require('../utils/constantes');

async function examenOu404(id) {
  const x = await Examen.trouver(entier(id, 'id'));
  if (!x) throw new HttpError(404, 'Examen introuvable.');
  return x;
}

// Une enveloppe est suivie par examen, avec un signataire responsable par salle.
async function construirePlan(examen, { autoriserSansResponsable = false } = {}) {
  const jures = await Decharge.jures(examen.classe_id, examen.salle_id);
  const responsableManquant = jures.length === 0;
  if (responsableManquant && !autoriserSansResponsable) {
    throw new HttpError(409, "Aucun responsable de décharge n'est désigné pour cette salle.");
  }
  const presents = await Decharge.presents(examen.id);

  const etapes = [{
    ordre: 1,
    etape: 'depot',
    surveillant_id: jures[0]?.id ?? null,
    signataire: jures[0]?.nom ?? null,
    signataire_titre: jures[0]?.titre || null,
    salle: examen.salle,
    enveloppes_attendues: null,
  }];
  etapes.push({
    ordre: 2,
    etape: 'remise',
    enseignant_id: examen.enseignant_id,
    signataire: `${examen.enseignant_titre || 'Pr'} ${examen.enseignant}`,
    enveloppes_attendues: null,
  });
  etapes.push({
    ordre: 3,
    etape: 'retour',
    enseignant_id: examen.enseignant_id,
    signataire: `${examen.enseignant_titre || 'Pr'} ${examen.enseignant}`,
    enveloppes_attendues: null,
  });
  return { presents, etapes, responsable_decharge_manquant: responsableManquant };
}

function fusionner(plan, signees, historique, retourActif) {
  const parOrdre = new Map(signees.map((s) => [s.ordre, s]));
  const historiqueParOrdre = new Map();
  historique.forEach((signature) => {
    if (!historiqueParOrdre.has(signature.ordre)) historiqueParOrdre.set(signature.ordre, []);
    historiqueParOrdre.get(signature.ordre).push(signature);
  });
  const ordreRetourne = retourActif ? Number(retourActif.ordre_retourne) : null;
  let prochaine = null;
  const etapes = plan.etapes.map((e) => {
    const s = parOrdre.get(e.ordre);
    if (s) {
      return {
        ...e,
        etat: e.ordre === ordreRetourne ? 'a_corriger' : 'signee',
        enveloppes_attendues: s.copies_attendues,
        enveloppes_comptees: s.copies_comptees,
        ecart: e.ordre === 1
          ? 0
          : s.copies_comptees - (parOrdre.get(e.ordre - 1)?.copies_comptees ?? s.copies_comptees),
        signe_le: s.signe_le,
        signature: s.signature,
        version: s.version,
        historique: historiqueParOrdre.get(e.ordre) || [],
      };
    }
    if (e.ordre > 1) {
      e.enveloppes_attendues = parOrdre.get(e.ordre - 1)?.copies_comptees ?? null;
    }
    if (prochaine === null) prochaine = e.ordre;
    return { ...e, etat: e.ordre === prochaine ? 'a_signer' : 'en_attente' };
  });
  return {
    etapes,
    prochaine_ordre: prochaine,
    terminee: prochaine === null && !retourActif,
    retour_actif: retourActif,
  };
}

async function examensDuGroupe(examen) {
  const examens = await Examen.lister({ session_id: examen.session_id });
  return examens.filter((item) => item.date_examen === examen.date_examen
    && Number(item.matiere_id) === Number(examen.matiere_id)
    && item.niveau === examen.niveau
    && (examen.niveau === 'L1' && estParcoursL1Commun(examen.parcours)
      ? estParcoursL1Commun(item.parcours)
      : item.parcours === examen.parcours)
    && phase(item) === 'terminee')
    .sort((a, b) => Number(a.id) - Number(b.id));
}

async function detailSimple(examen) {
  const plan = await construirePlan(examen, { autoriserSansResponsable: true });
  const signees = await Decharge.signees(examen.id);
  const historique = await Decharge.historique(examen.id);
  const retourActif = await Decharge.retourActif(examen.id);
  return {
    examen,
    presents: plan.presents,
    responsable_decharge_manquant: plan.responsable_decharge_manquant,
    ...fusionner(plan, signees, historique, retourActif),
    signees,
  };
}

async function detailGroupe(examens, examenSelectionneId = examens[0].id) {
  const membres = await Promise.all(examens.map(detailSimple));
  const principal = membres[0];
  const depots = membres.map((membre, index) => {
    const signature = membre.signees.find((item) => Number(item.ordre) === 1);
    const etapePlan = membre.etapes[0];
    return {
      ...etapePlan,
      id: `depot-${membre.examen.id}`,
      numero_affichage: index + 1,
      examen_id: membre.examen.id,
      niveau: membre.examen.niveau,
      parcours: membre.examen.parcours,
      groupe: membre.examen.groupe,
      presents: membre.presents,
      enveloppes_attendues: signature?.copies_attendues ?? null,
      enveloppes_comptees: signature?.copies_comptees ?? null,
      signe_le: signature?.signe_le ?? null,
      signature: signature?.signature ?? null,
      historique: etapePlan.historique || [],
      etat: membre.responsable_decharge_manquant
        ? 'responsable_manquant'
        : signature
          ? (membre.retour_actif?.ordre_retourne === 1 ? 'a_corriger' : 'signee')
          : 'a_signer',
    };
  });
  const premierDepotEnAttente = depots.find((etape) => etape.etat === 'a_corriger')
    || depots.find((etape) => etape.etat === 'a_signer');
  depots.forEach((etape) => {
    if (etape.etat === 'a_signer' && etape.id !== premierDepotEnAttente?.id) {
      etape.etat = 'en_attente';
    }
  });
  const totalEnveloppes = depots.reduce((total, etape) => (
    total + (Number(etape.enveloppes_comptees) || 0)
  ), 0);
  const globalPlan = {
    etapes: [
      { ordre: 1, etape: 'depot', enveloppes_attendues: totalEnveloppes },
      ...principal.etapes.slice(1),
    ],
  };
  const historiquePrincipal = principal.etapes.flatMap((etape) => etape.historique || []);
  const global = fusionner(globalPlan, principal.signees, historiquePrincipal, principal.retour_actif);
  const totalPresents = membres.reduce((total, membre) => total + membre.presents, 0);
  const etapes = [
    ...depots,
    ...global.etapes.slice(1).map((etape) => ({
      ...etape,
      id: `etape-${etape.ordre}`,
      numero_affichage: examens.length + etape.ordre - 1,
      examen_id: principal.examen.id,
      enveloppes_attendues: etape.ordre === 2 ? totalEnveloppes : etape.enveloppes_attendues,
    })),
  ];
  const depotManquant = depots.some((etape) => etape.etat === 'responsable_manquant');
  const depotsComplets = depots.every((etape) => etape.etat === 'signee');
  const prochaineEtape = depotManquant
    ? null
    : depots.find((etape) => etape.etat === 'a_corriger')
      || depots.find((etape) => etape.etat === 'a_signer')
      || (depotsComplets && (
        etapes.find((etape) => etape.etat === 'a_corriger' && etape.ordre > 1)
        || etapes.find((etape) => etape.ordre === global.prochaine_ordre)
      ));
  return {
    examen: {
      id: examenSelectionneId,
      principal_id: principal.examen.id,
      session_id: principal.examen.session_id,
      matiere_id: principal.examen.matiere_id,
      matiere: principal.examen.matiere,
      niveau: principal.examen.niveau,
      parcours: principal.examen.parcours,
      enseignant_titre: principal.examen.enseignant_titre,
      enseignant: principal.examen.enseignant,
      date_examen: principal.examen.date_examen,
      phase: principal.examen.phase,
      groupe: null,
      groupe_decharge: true,
    },
    examens: membres.map((membre) => ({
      id: membre.examen.id,
      classe_id: membre.examen.classe_id,
      niveau: membre.examen.niveau,
      parcours: membre.examen.parcours,
      groupe: membre.examen.groupe,
      salle_id: membre.examen.salle_id,
      salle: membre.examen.salle,
      surveillants: membre.examen.surveillants,
      enseignant: membre.examen.enseignant,
      presents: membre.presents,
    })),
    presents: totalPresents,
    total_enveloppes: totalEnveloppes,
    responsable_decharge_manquant: depotManquant,
    etapes,
    prochaine_ordre: prochaineEtape?.ordre ?? null,
    etape_active_id: prochaineEtape?.id ?? null,
    terminee: depotsComplets && global.terminee,
    retour_actif: global.retour_actif,
  };
}

async function enregistrerSignatureExamen(examen, body) {
  if (phase(examen) !== 'terminee') {
    throw new HttpError(409, "La décharge n'est possible qu'une fois l'examen terminé et la présence clôturée.");
  }
  const plan = await construirePlan(examen);
  if (plan.presents === 0) throw new HttpError(409, 'Aucun étudiant présent : rien à décharger.');

  const signees = await Decharge.signees(examen.id);
  const retourActif = await Decharge.retourActif(examen.id);
  const { prochaine_ordre } = fusionner(plan, signees, [], retourActif);
  if (prochaine_ordre === null && !retourActif) throw new HttpError(409, 'Toutes les décharges sont déjà signées.');

  requis(body, ['ordre', 'enveloppes_comptees', 'signature']);
  const ordre = entier(body.ordre, 'ordre');
  const ordreAttendu = retourActif ? Number(retourActif.ordre_retourne) : prochaine_ordre;
  if (ordre !== ordreAttendu) {
    throw new HttpError(409, `L'étape ${ordreAttendu} doit être signée en premier.`);
  }
  const enveloppesComptees = entier(body.enveloppes_comptees, 'enveloppes_comptees');
  const etape = plan.etapes.find((e) => e.ordre === ordre);
  const precedent = ordre > 1 ? signees.find((s) => s.ordre === ordre - 1) : null;
  const enveloppesAttendues = ordre === 1 ? enveloppesComptees : precedent?.copies_comptees;
  if (ordre === 1 && enveloppesComptees < 1) {
    throw new HttpError(409, 'Au moins une enveloppe doit être déposée avant la signature.');
  }
  if (ordre > 1 && enveloppesComptees !== enveloppesAttendues) {
    throw new HttpError(409, 'Le nombre d’enveloppes doit correspondre au transfert précédent avant la signature.');
  }

  const signature = String(body.signature);
  if (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(signature) || signature.length < 200) {
    throw new HttpError(400, 'Une signature manuscrite est requise.');
  }
  const donneesSignature = {
    examen_id: examen.id,
    ordre,
    etape: etape.etape,
    surveillant_id: etape.surveillant_id || null,
    enseignant_id: etape.enseignant_id || null,
    copies_attendues: enveloppesAttendues,
    copies_comptees: enveloppesComptees,
    signature,
  };
  if (retourActif) {
    await Decharge.ajouterCorrection({
      ...donneesSignature,
      version: (signees.find((s) => s.ordre === ordre)?.version || 1) + 1,
    }, retourActif.id);
  } else {
    await Decharge.ajouter(donneesSignature);
  }
  return {
    message: retourActif ? 'Signature corrigée et enregistrée.' : 'Décharge signée.',
    etape: etape.etape,
    signataire: etape.signataire,
    enveloppes_attendues: enveloppesAttendues,
    enveloppes_comptees: enveloppesComptees,
    ecart: 0,
    alerte: null,
  };
}

exports.detail = async (req, res) => {
  const examen = await examenOu404(req.params.id);
  const plan = await construirePlan(examen, { autoriserSansResponsable: true });
  const signees = await Decharge.signees(examen.id);
  const historique = await Decharge.historique(examen.id);
  const retourActif = await Decharge.retourActif(examen.id);
  res.json({
    examen: {
      id: examen.id,
      matiere: examen.matiere,
      niveau: examen.niveau,
      parcours: examen.parcours,
      salle: examen.salle,
      enseignant_titre: examen.enseignant_titre,
      enseignant: examen.enseignant,
      date_examen: examen.date_examen,
      phase: phase(examen),
    },
    presents: plan.presents,
    responsable_decharge_manquant: plan.responsable_decharge_manquant,
    ...fusionner(plan, signees, historique, retourActif),
  });
};

async function validerSignature(signature) {
  if (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(signature) || signature.length < 200) {
    throw new HttpError(400, 'Une signature manuscrite est requise.');
  }
}

exports.detailGroupe = async (req, res) => {
  const examen = await examenOu404(req.params.id);
  const examens = await examensDuGroupe(examen);
  if (examens.length < 2) {
    res.json(await detailSimple(examen));
    return;
  }
  res.json(await detailGroupe(examens, examen.id));
};

exports.signer = async (req, res) => {
  const examen = await examenOu404(req.params.id);
  res.status(201).json(await enregistrerSignatureExamen(examen, req.body));
};

exports.modifierSignature = async (req, res) => {
  const examen = await examenOu404(req.params.id);
  if (phase(examen) !== 'terminee') {
    throw new HttpError(409, 'La signature ne peut être modifiée qu’après la clôture des présences.');
  }
  requis(req.body, ['ordre', 'signature']);
  const ordre = entier(req.body.ordre, 'ordre');
  if (![1, 2, 3].includes(ordre)) throw new HttpError(400, 'Étape de décharge invalide.');
  const signature = String(req.body.signature);
  await validerSignature(signature);
  if (await Decharge.retourActif(examen.id)) {
    throw new HttpError(409, 'Terminez la correction en attente avant de modifier une signature.');
  }
  const existante = (await Decharge.signees(examen.id)).find((item) => Number(item.ordre) === ordre);
  if (!existante) throw new HttpError(404, 'Signature introuvable.');
  await Decharge.modifierSignature({ ...existante, signature, unite: 'enveloppes' });
  res.json({ message: 'Signature modifiée et enregistrée.' });
};

exports.modifierSignatureGroupe = async (req, res) => {
  requis(req.body, ['ordre', 'signature']);
  const examen = await examenOu404(req.params.id);
  const examens = await examensDuGroupe(examen);
  if (examens.length < 2) throw new HttpError(400, 'Ce regroupement ne contient pas plusieurs examens.');
  const groupe = await detailGroupe(examens);
  const ordre = entier(req.body.ordre, 'ordre');
  if (![1, 2, 3].includes(ordre)) throw new HttpError(400, 'Étape de décharge invalide.');
  const signature = String(req.body.signature);
  await validerSignature(signature);

  const examenCibleId = ordre === 1
    ? entier(req.body.examen_id, 'examen_id')
    : groupe.examen.principal_id;
  if (ordre === 1 && !examens.some((item) => Number(item.id) === examenCibleId)) {
    throw new HttpError(400, "L'examen ne fait pas partie de ce regroupement.");
  }
  if (await Decharge.retourActif(examenCibleId)) {
    throw new HttpError(409, 'Terminez la correction en attente avant de modifier une signature.');
  }
  const existante = (await Decharge.signees(examenCibleId))
    .find((item) => Number(item.ordre) === ordre);
  if (!existante) throw new HttpError(404, 'Signature introuvable.');
  await Decharge.modifierSignature({ ...existante, signature, unite: 'enveloppes' });
  res.json({ message: 'Signature modifiée et enregistrée.' });
};

exports.signerGroupe = async (req, res) => {
  requis(req.body, ['ordre', 'enveloppes_comptees', 'signature']);
  const examen = await examenOu404(req.params.id);
  const examens = await examensDuGroupe(examen);
  if (examens.length < 2) throw new HttpError(400, 'Ce regroupement ne contient pas plusieurs examens.');
  const ordre = entier(req.body.ordre, 'ordre');
  if (ordre === 1) {
    const examenDepot = await examenOu404(req.body.examen_id);
    if (!examens.some((item) => Number(item.id) === Number(examenDepot.id))) {
      throw new HttpError(400, "L'examen ne fait pas partie de ce regroupement.");
    }
    const groupe = await detailGroupe(examens);
    const prochainDepot = groupe.etapes.find((etape) => etape.etape === 'depot' && etape.etat !== 'signee');
    if (prochainDepot?.examen_id !== examenDepot.id) {
      throw new HttpError(409, 'Les dépôts doivent être signés salle par salle dans l’ordre affiché.');
    }
    if (phase(examenDepot) !== 'terminee') {
      throw new HttpError(409, "La décharge n'est possible qu'une fois l'examen terminé et la présence clôturée.");
    }
    const plan = await construirePlan(examenDepot);
    if (plan.responsable_decharge_manquant) {
      throw new HttpError(409, "Aucun responsable de décharge n'est désigné pour cette salle.");
    }
    const compte = entier(req.body.enveloppes_comptees, 'enveloppes_comptees');
    const signature = String(req.body.signature);
    await validerSignature(signature);
    const dejaSigne = await Decharge.signees(examenDepot.id);
    const retourDepot = await Decharge.retourActif(examenDepot.id);
    const signatureDepot = dejaSigne.find((item) => Number(item.ordre) === 1);
    if (signatureDepot && !retourDepot) {
      throw new HttpError(409, 'Le dépôt de cette salle est déjà signé.');
    }
    const donneesDepot = {
      examen_id: examenDepot.id,
      ordre: 1,
      etape: 'depot',
      surveillant_id: plan.etapes[0].surveillant_id,
      enseignant_id: null,
      copies_attendues: compte,
      copies_comptees: compte,
      signature,
    };
    if (retourDepot) {
      await Decharge.ajouterCorrection({
        ...donneesDepot,
        version: (signatureDepot?.version || 1) + 1,
      }, retourDepot.id);
    } else {
      await Decharge.ajouter(donneesDepot);
    }
    res.status(201).json({
      message: 'Décharge signée.',
      etape: 'depot',
      signataire: plan.etapes[0].signataire,
      enveloppes_attendues: compte,
      enveloppes_comptees: compte,
      ecart: 0,
      alerte: null,
    });
    return;
  }

  if (![2, 3].includes(ordre)) throw new HttpError(400, 'Étape de décharge invalide.');
  const groupe = await detailGroupe(examens);
  if (groupe.responsable_decharge_manquant) {
    throw new HttpError(409, "Un responsable de décharge manque dans au moins une salle.");
  }
  if (groupe.etapes.some((etape) => etape.etape === 'depot' && etape.etat !== 'signee')) {
    throw new HttpError(409, 'Les dépôts de toutes les salles doivent être signés avant la remise au correcteur.');
  }
  if (groupe.etape_active_id !== `etape-${ordre}`) {
    throw new HttpError(409, `L'étape ${groupe.prochaine_ordre} doit être signée en premier.`);
  }

  const principal = examens[0];
  const signature = String(req.body.signature);
  await validerSignature(signature);
  const enveloppesComptees = entier(req.body.enveloppes_comptees, 'enveloppes_comptees');
  const totalDepose = groupe.total_enveloppes;
  const signees = await Decharge.signees(principal.id);
  const retourActif = await Decharge.retourActif(principal.id);
  const precedente = signees.find((item) => Number(item.ordre) === ordre - 1);
  const attendues = ordre === 2 ? totalDepose : precedente?.copies_comptees;
  if (!attendues || enveloppesComptees !== attendues) {
    throw new HttpError(409, 'Le nombre d’enveloppes doit correspondre au total transféré avant la signature.');
  }
  const etape = ordre === 2 ? 'remise' : 'retour';
  const donnees = {
    examen_id: principal.id,
    ordre,
    etape,
    surveillant_id: null,
    enseignant_id: principal.enseignant_id,
    copies_attendues: attendues,
    copies_comptees: enveloppesComptees,
    signature,
  };
  if (retourActif) {
    await Decharge.ajouterCorrection({
      ...donnees,
      version: (signees.find((item) => Number(item.ordre) === ordre)?.version || 1) + 1,
    }, retourActif.id);
  } else {
    await Decharge.ajouter(donnees);
  }
  res.status(201).json({
    message: 'Décharge signée.',
    etape,
    signataire: `${principal.enseignant_titre || 'Pr'} ${principal.enseignant}`,
    enveloppes_attendues: attendues,
    enveloppes_comptees: enveloppesComptees,
    ecart: 0,
    alerte: null,
  });
};

exports.retournerGroupe = async (req, res) => {
  const examen = await examenOu404(req.params.id);
  const examens = await examensDuGroupe(examen);
  if (examens.length < 2) throw new HttpError(400, 'Ce regroupement ne contient pas plusieurs examens.');
  const groupe = await detailGroupe(examens);
  const ordre = entier(req.body.ordre, 'ordre');
  const enveloppesComptees = entier(req.body.enveloppes_comptees, 'enveloppes_comptees');
  if (![2, 3].includes(ordre) || groupe.prochaine_ordre !== ordre) {
    throw new HttpError(409, 'Cette étape ne peut pas être renvoyée pour correction.');
  }
  const etape = groupe.etapes.find((item) => item.ordre === ordre);
  if (!etape || etape.enveloppes_attendues == null || enveloppesComptees < 0
    || enveloppesComptees === Number(etape.enveloppes_attendues)) {
    throw new HttpError(409, 'Il n’y a aucun écart à renvoyer au signataire précédent.');
  }
  const cible = ordre === 2
    ? [...groupe.etapes].reverse().find((item) => item.etape === 'depot' && item.etat === 'signee')
    : null;
  const examenCibleId = cible?.examen_id || groupe.examen.principal_id;
  const ordreRetourne = ordre - 1;
  const existant = await Decharge.retourActif(examenCibleId);
  if (existant) throw new HttpError(409, 'Une correction est déjà en attente pour cette salle.');
  const retour = await Decharge.demanderRetour({
    examen_id: examenCibleId,
    ordre_retourne: ordreRetourne,
    ordre_declencheur: ordre,
    copies_attendues: etape.enveloppes_attendues,
    copies_comptees: enveloppesComptees,
  });
  res.status(201).json({
    message: 'Étape renvoyée au signataire précédent.',
    signataire: cible?.signataire || groupe.etapes.find((item) => item.ordre === ordreRetourne)?.signataire,
    retour,
  });
};

exports.retourner = async (req, res) => {
  const examen = await examenOu404(req.params.id);
  if (phase(examen) !== 'terminee') {
    throw new HttpError(409, 'Le retour est possible après la clôture des présences.');
  }
  const plan = await construirePlan(examen);
  if (plan.presents === 0) throw new HttpError(409, 'Aucun étudiant présent : rien à décharger.');
  const retourActif = await Decharge.retourActif(examen.id);
  if (retourActif) throw new HttpError(409, 'Une correction vers le signataire précédent est déjà en cours.');

  const signees = await Decharge.signees(examen.id);
  const circuit = fusionner(plan, signees, [], null);
  const { prochaine_ordre: ordreDeclencheur } = circuit;
  if (ordreDeclencheur === null) throw new HttpError(409, 'Toutes les décharges sont déjà signées.');

  requis(req.body, ['ordre', 'enveloppes_comptees']);
  const ordre = entier(req.body.ordre, 'ordre');
  if (ordre !== ordreDeclencheur) throw new HttpError(409, `L'étape ${ordreDeclencheur} est celle qui doit être vérifiée.`);
  const enveloppesComptees = entier(req.body.enveloppes_comptees, 'enveloppes_comptees');
  const etape = circuit.etapes.find((e) => e.ordre === ordre);
  if (etape.enveloppes_attendues === null || enveloppesComptees === etape.enveloppes_attendues) {
    throw new HttpError(409, 'Il n’y a aucun écart à renvoyer au signataire précédent.');
  }
  if (enveloppesComptees < 1) throw new HttpError(409, 'Au moins une enveloppe doit être comptée.');
  const ordreRetourne = ordre - 1;
  if (ordreRetourne < 1 || !signees.some((signature) => signature.ordre === ordreRetourne)) {
    throw new HttpError(409, 'Aucune signature précédente ne peut être renvoyée. Corrige le nombre compté avant de continuer.');
  }
  const retour = await Decharge.demanderRetour({
    examen_id: examen.id,
    ordre_retourne: ordreRetourne,
    ordre_declencheur: ordre,
    copies_attendues: etape.enveloppes_attendues,
    copies_comptees: enveloppesComptees,
  });
  const etapePrecedente = plan.etapes.find((e) => e.ordre === ordreRetourne);
  res.status(201).json({
    message: 'Étape renvoyée au signataire précédent.',
    signataire: etapePrecedente.signataire,
    ecart: enveloppesComptees - etape.enveloppes_attendues,
    retour,
  });
};