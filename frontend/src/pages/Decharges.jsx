import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import SignaturePad from 'signature_pad';
import api from '../services/api';
import { useAnnee } from '../context/AnneeContext';
import Notification from '../components/Notification';
import { useLanguage } from '../context/LanguageContext';
import {
  libelleParcours,
  libelleParcoursNiveau,
  estParcoursL1Commun,
  NIVEAUX,
  PARCOURS_PAR_NIVEAU,
} from '../constantes';
import usePersistedState from '../usePersistedState';
import usePageSearch from '../usePageSearch';
import '../components/PageReferentiel.css';
import './Decharges.css';

function phaseExamen(examen) {
  if (examen.phase) return examen.phase === 'terminee';
  const fin = new Date(`${examen.date_examen}T${examen.heure_fin}:00`);
  return Date.now() > fin.getTime() + 20 * 60 * 1000;
}

function dateLocale(date, locale) {
  return new Date(`${date}T00:00:00`).toLocaleDateString(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function nomSignataire(etape, titre, t) {
  const signataire = String(etape.signataire || '').trim();
  const titreDansNom = signataire.match(/^(Pr|Dr|Mr|Mme|Professeur|Docteur|Monsieur|Madame)\s+/i)?.[1];
  const nom = signataire.replace(/^(Pr|Dr|Mr|Mme|Professeur|Docteur|Monsieur|Madame)\s+/i, '').trim();
  if (etape.etape === 'depot' && !nom) return t('Responsable de décharge non désigné');

  const titreActif = titre || titreDansNom || 'Mr';
  const titreAffiche = libelleTitreEnseignant(titreActif, t);
  if (etape.etape === 'depot') {
    return nom ? `${titreAffiche} ${nom}` : titreAffiche;
  }

  if (!signataire) return t('Responsable de décharge non désigné');
  return signataire.replace(/^(Pr|Dr|Mr|Mme|Professeur|Docteur|Monsieur|Madame)\s+/i, (titreOriginal) => (
    `${libelleTitreEnseignant(titreOriginal.trim(), t)} `
  ));
}

function titreEtape(etape, t, titreSignataire) {
  if (etape.etape === 'depot') {
    const responsable = nomSignataire(etape, titreSignataire, t);
    return etape.signataire
      ? `${responsable} · ${t('Dépôt des enveloppes')}`
      : responsable;
  }
  const signataire = nomSignataire(etape, titreSignataire, t);
  if (etape.etape === 'remise') return `${t('Remise au correcteur')} · ${signataire}`;
  return `${t('Retour des enveloppes')} · ${signataire}`;
}

function identifiantEtape(etape) {
  return etape.id || `${etape.examen_id || ''}-${etape.ordre}`;
}

function libelleSalle(salle, t) {
  const nom = String(salle || '').trim().replace(/^salle\s+/i, '');
  return nom ? `${t('Salle')} ${nom}` : '';
}

function libelleTitreEnseignant(titre, t) {
  const valeur = String(titre || '').trim();
  const titres = {
    Pr: 'PR',
    Professeur: 'PR',
    'Prof.': 'PR',
    Dr: 'DR',
    Docteur: 'DR',
    Mr: 'MR',
    Monsieur: 'MR',
    Mme: 'Mme',
    Madame: 'Mme',
  };
  const libelle = titres[valeur] || titres[valeur.replace(/\.$/, '')] || valeur || 'MR';
  return t(libelle) || libelle;
}

function cleGroupeDecharge(examen) {
  const cle = [
    examen.session_id,
    examen.date_examen,
    examen.matiere_id,
    examen.niveau,
  ];
  if (examen.niveau !== 'L1' || !estParcoursL1Commun(examen.parcours)) cle.push(examen.parcours);
  return cle.join(':');
}

function compteursDechargesGroupe(detail) {
  const compteurs = new Map((detail.examens || []).map((examen) => [Number(examen.id), 0]));
  const examenPrincipal = Number(detail.examen.principal_id);
  detail.etapes.forEach((etape) => {
    if (!etape.signature) return;
    const examenId = Number(etape.examen_id || examenPrincipal);
    compteurs.set(examenId, (compteurs.get(examenId) || 0) + 1);
  });
  return compteurs;
}

function optionsParcoursDecharges(examens, niveauxFiltres, locale) {
  const parcoursParNiveau = new Map();
  const niveauxDisponibles = new Set([
    ...examens
      .filter((examen) => !niveauxFiltres.length || niveauxFiltres.includes(examen.niveau))
      .map((examen) => examen.niveau)
      .filter(Boolean),
    ...niveauxFiltres,
  ]);

  niveauxDisponibles.forEach((niveau) => {
    parcoursParNiveau.set(niveau, new Set(PARCOURS_PAR_NIVEAU[niveau] || []));
  });
  examens.forEach((examen) => {
    if (niveauxFiltres.length && !niveauxFiltres.includes(examen.niveau)) return;
    if (examen.parcours) parcoursParNiveau.get(examen.niveau)?.add(examen.parcours);
    });
    return [
      ...[...parcoursParNiveau.entries()].flatMap(([niveau, parcours]) => {
        if (niveau !== 'L1') {
          return [...parcours].map((valeur) => ({
            valeur: `PARCOURS:${valeur}`,
            niveau,
            parcours: [valeur],
            libelle: libelleParcours(valeur),
          }));
        }
        const communs = [...parcours].filter(estParcoursL1Commun);
        const particuliers = [...parcours].filter((valeur) => !estParcoursL1Commun(valeur));
        return [
          ...(communs.length ? [{
            valeur: 'L1:PRO/ISII',
            niveau,
            parcours: communs,
            libelle: 'PRO/ISII',
          }] : []),
          ...particuliers.map((valeur) => ({
            valeur: `PARCOURS:${valeur}`,
            niveau,
            parcours: [valeur],
            libelle: libelleParcours(valeur),
          })),
        ];
      }),
    ].sort((a, b) => (
      a.niveau.localeCompare(b.niveau, locale, { numeric: true })
      || a.libelle.localeCompare(b.libelle, locale)
    ));
  }

export default function Decharges() {
  const { t, locale } = useLanguage();
  const { annee, semestre, sessions } = useAnnee();
  const [examens, setExamens] = useState([]);
  const [examenId, setExamenId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [anneeChargeeId, setAnneeChargeeId] = useState(null);
  const [chargementDetail, setChargementDetail] = useState(false);
  const [enveloppesComptees, setEnveloppesComptees] = useState('');
  const [typeSession, setTypeSession] = usePersistedState('filtres:decharges:session', 'normale');
  const [recherche, setRecherche] = usePersistedState('filtres:decharges:recherche', '');
  usePageSearch(setRecherche);
  const [aujourdhuiUniquement, setAujourdhuiUniquement] = usePersistedState('filtres:decharges:aujourdhui', false);
  const [niveauxFiltres, setNiveauxFiltres] = usePersistedState('filtres:decharges:niveaux', []);
  const [parcoursFiltres, setParcoursFiltres] = usePersistedState('filtres:decharges:parcours', []);
  const [filtreOuvert, setFiltreOuvert] = useState(null);
  const [sessionMenuOuvert, setSessionMenuOuvert] = useState(false);
  const [signaturePrete, setSignaturePrete] = useState(false);
  const [enregistrement, setEnregistrement] = useState(false);
  const [message, setMessage] = useState(null);
  const [etapeModificationId, setEtapeModificationId] = useState(null);
  const examensRef = useRef(examens);
  const signatureRef = useRef(null);
  const padRef = useRef(null);
  const filtreRef = useRef(null);
  const sessionMenuRef = useRef(null);

  useEffect(() => {
    examensRef.current = examens;
  }, [examens]);
  useEffect(() => {
    if (!filtreOuvert) return undefined;
    const fermerExterieur = (event) => {
      if (!filtreRef.current?.contains(event.target)) setFiltreOuvert(null);
    };
    const fermerEchap = (event) => {
      if (event.key === 'Escape') setFiltreOuvert(null);
    };
    document.addEventListener('pointerdown', fermerExterieur);
    window.addEventListener('keydown', fermerEchap);
    return () => {
      document.removeEventListener('pointerdown', fermerExterieur);
      window.removeEventListener('keydown', fermerEchap);
    };
  }, [filtreOuvert]);

  useEffect(() => {
    if (!sessionMenuOuvert) return undefined;
    const fermerExterieur = (event) => {
      if (!sessionMenuRef.current?.contains(event.target)) setSessionMenuOuvert(false);
    };
    const fermerEchap = (event) => {
      if (event.key === 'Escape') setSessionMenuOuvert(false);
    };
    document.addEventListener('pointerdown', fermerExterieur);
    window.addEventListener('keydown', fermerEchap);
    return () => {
      document.removeEventListener('pointerdown', fermerExterieur);
      window.removeEventListener('keydown', fermerEchap);
    };
  }, [sessionMenuOuvert]);

  const chargement = Boolean(annee?.id) && anneeChargeeId !== annee.id;
  const semestreDe = useCallback((examen) => (
    sessions.find((session) => Number(session.id) === Number(examen.session_id))?.semestre || ''
  ), [sessions]);
  const examensSession = useMemo(
    () => (anneeChargeeId === annee?.id
      ? examens.filter((examen) => sessions.some(
        (session) => Number(session.id) === Number(examen.session_id)
          && session.type === typeSession
          && session.semestre === semestre
      ))
      : []),
    [anneeChargeeId, annee?.id, examens, sessions, typeSession, semestre]
  );
  const examensTermines = useMemo(
    () => examensSession.filter((examen) => (
      phaseExamen(examen) && examen.date_examen <= new Date().toLocaleDateString('sv-SE')
    )),
    [examensSession]
  );
  const examensSelonDate = useMemo(() => (
    aujourdhuiUniquement
      ? examensTermines.filter((examen) => examen.date_examen === new Date().toLocaleDateString('sv-SE'))
      : examensTermines
  ), [aujourdhuiUniquement, examensTermines]);
  useEffect(() => {
    if (niveauxFiltres.length <= 1) return;
    const prochainsNiveaux = [niveauxFiltres[0]];
    setNiveauxFiltres(prochainsNiveaux);
    const valeursDisponibles = new Set(optionsParcoursDecharges(
      examensSelonDate,
      prochainsNiveaux,
      locale
    ).map((option) => option.valeur));
    setParcoursFiltres((actifs) => actifs.filter((parcours) => (
      valeursDisponibles.has(parcours)
        || examensSelonDate.some((examen) => (
          prochainsNiveaux.includes(examen.niveau)
          && (parcours === examen.parcours
            || parcours === `${examen.niveau}:${examen.parcours}`
            || parcours === `PARCOURS:${examen.parcours}`)
        ))
    )));
  }, [examensSelonDate, locale, niveauxFiltres, setNiveauxFiltres, setParcoursFiltres]);
  const niveaux = useMemo(
    () => [...new Set([
      ...NIVEAUX,
      ...examensSelonDate.map((examen) => examen.niveau).filter(Boolean),
    ])].sort((a, b) => a.localeCompare(b, locale, { numeric: true })),
    [examensSelonDate, locale]
  );
  const parcoursDisponibles = useMemo(
    () => optionsParcoursDecharges(examensSelonDate, niveauxFiltres, locale),
    [examensSelonDate, locale, niveauxFiltres]
  );
  const parcoursOptions = useMemo(
    () => [...new Map(parcoursDisponibles.map((parcours) => [parcours.valeur, parcours])).values()],
    [parcoursDisponibles]
  );
  const examensFiltres = useMemo(() => {
    const terme = recherche.trim().toLocaleLowerCase(locale);
    const rangsNiveaux = ['L1', 'L2', 'L3', 'M1', 'M2'];
    return examensSelonDate.filter((examen) => {
      const correspondAuNiveau = !niveauxFiltres.length || niveauxFiltres.includes(examen.niveau);
      const correspondAuParcours = !parcoursFiltres.length || parcoursFiltres.some((selection) => (
        selection === `PARCOURS:${examen.parcours}`
        || selection === `${examen.niveau}:${examen.parcours}`
        || (examen.niveau === 'L1' && estParcoursL1Commun(examen.parcours)
          && selection === 'L1:PRO/ISII'
        )
        || selection === examen.parcours
      ));
      const texte = [
        examen.matiere,
        examen.niveau,
        examen.parcours,
        semestreDe(examen),
        examen.enseignant_titre,
        examen.enseignant,
        dateLocale(examen.date_examen, locale),
      ].filter(Boolean).join(' ').toLocaleLowerCase(locale);
      return correspondAuNiveau && correspondAuParcours && (!terme || texte.includes(terme));
    }).sort((a, b) => (
      (rangsNiveaux.indexOf(a.niveau) < 0 ? 99 : rangsNiveaux.indexOf(a.niveau))
        - (rangsNiveaux.indexOf(b.niveau) < 0 ? 99 : rangsNiveaux.indexOf(b.niveau))
      || String(a.parcours || '').localeCompare(String(b.parcours || ''), locale, { numeric: true })
      || String(a.date_examen).localeCompare(String(b.date_examen))
      || String(a.matiere || '').localeCompare(String(b.matiere || ''), locale)
    ));
  }, [examensSelonDate, locale, niveauxFiltres, parcoursFiltres, recherche, semestreDe]);
  const idsExamensFiltres = useMemo(
    () => new Set(examensFiltres.map((examen) => Number(examen.id))),
    [examensFiltres]
  );
  const examensAffiches = useMemo(() => {
    const groupes = new Map();
    examensSelonDate.forEach((examen) => {
      const cle = cleGroupeDecharge(examen);
      if (!groupes.has(cle)) groupes.set(cle, []);
      groupes.get(cle).push(examen);
    });
    return [...groupes.entries()]
      .filter(([, examensDuGroupe]) => examensDuGroupe.some((examen) => idsExamensFiltres.has(Number(examen.id))))
      .map(([cle, examensDuGroupe]) => ({
      cle,
      examens: examensDuGroupe.sort((a, b) => Number(a.id) - Number(b.id)),
      dates: [...new Set(examensDuGroupe.map((examen) => examen.date_examen))].sort(),
      parcours: [...new Set(examensDuGroupe.map((examen) => examen.parcours).filter(Boolean))],
      groupes: [...new Set(examensDuGroupe.map((examen) => examen.groupe).filter(Boolean))]
        .sort((a, b) => String(a).localeCompare(String(b), locale, { numeric: true })),
      enseignants: [...new Set(examensDuGroupe.map((examen) => (
        [libelleTitreEnseignant(examen.enseignant_titre, t), examen.enseignant].filter(Boolean).join(' ')
      )).filter(Boolean))],
      }));
  }, [examensSelonDate, idsExamensFiltres, locale, t]);
  const examenActif = examensFiltres.find((examen) => examen.id === examenId) || examensFiltres[0];
  const idExamenActif = examenActif?.id || null;
  const detailActif = examenActif && detail?.examen.id === idExamenActif ? detail : null;
  const retourActif = detailActif?.retour_actif;
  const etapeActive = detailActif?.etapes.find((etape) => etape.etat === 'a_corriger')
    || detailActif?.etapes.find((etape) => etape.etat === 'a_signer');
  const etapeEdition = detailActif?.etapes.find((etape) => (
    `${idExamenActif}:${identifiantEtape(etape)}` === etapeModificationId
      && etape.etat === 'signee'
      && etape.signature
  ));
  const modeModification = Boolean(etapeEdition);
  const etapeFormulaire = etapeEdition || etapeActive;
  const correctionActive = etapeActive?.etat === 'a_corriger';
  const enveloppesCompteesNombre = enveloppesComptees === '' ? null : Number(enveloppesComptees);
  const minEnveloppes = detailActif?.examen.groupe_decharge && etapeActive?.ordre === 1 ? 0 : 1;
  const enveloppesCompteesValides = Number.isInteger(enveloppesCompteesNombre)
    && enveloppesCompteesNombre >= minEnveloppes;
  const copiesConformes = Boolean(etapeActive && enveloppesCompteesValides
    && (etapeActive.ordre === 1
      || (etapeActive.enveloppes_attendues !== null
        && enveloppesCompteesNombre === etapeActive.enveloppes_attendues)));
  const signaturePeutEtreEnregistree = modeModification || copiesConformes;
  const ecartSaisi = enveloppesCompteesValides && etapeActive
    ? etapeActive.ordre === 1
      ? 0
      : enveloppesCompteesNombre - etapeActive.enveloppes_attendues
    : null;
  const signaturePrecedente = etapeActive && (detailActif?.examen.groupe_decharge
    ? etapeActive.ordre === 2
      ? [...detailActif.etapes].reverse().find((etape) => etape.etape === 'depot' && etape.signature)
      : detailActif.etapes.find((etape) => etape.ordre === etapeActive.ordre - 1 && etape.signature)
    : detailActif?.etapes.find((etape) => etape.ordre === etapeActive.ordre - 1 && etape.signature));
  const signaturesManquantes = detailActif?.etapes.filter((etape) => etape.etat !== 'signee').length || 0;
  const statutCarteDecharge = (carte) => {
    const signees = carte.examens.reduce((total, examen) => (
      total + (Number(examen.decharges_signees) || 0)
    ), 0);
    if (signees >= carte.examens.length + 2) return 'terminee';
    if (signees > 0) return 'en-cours';
    return 'non-dechargee';
  };
  useEffect(() => {
    let actif = true;
    async function chargerExamens() {
      try {
        const { data } = await api.get('/examens', { params: { annee_id: annee?.id } });
        if (!actif) return;
        setExamens(data);
        setAnneeChargeeId(annee.id);
        setExamenId((actuel) => {
          if (data.some((examen) => examen.id === actuel)) return actuel;
          const disponible = data
            .filter((examen) => phaseExamen(examen) && examen.date_examen <= new Date().toLocaleDateString('sv-SE'))
            .sort((a, b) => `${b.date_examen}${b.heure_fin}`.localeCompare(`${a.date_examen}${a.heure_fin}`))[0];
          return disponible?.id || null;
        });
      } catch (erreur) {
        if (actif) {
          setAnneeChargeeId(annee.id);
          setMessage({
            type: 'err',
            texte: erreur.response?.data?.erreur || 'Impossible de charger les examens.',
          });
        }
      }
    }

    if (annee?.id) chargerExamens();
    return () => {
      actif = false;
    };
  }, [annee?.id]);

  const chargerDetail = useCallback(async (id) => {
    if (!id) {
      setDetail(null);
      return;
    }
    setChargementDetail(true);
    try {
      const examensCourants = examensRef.current;
      const examenSelectionne = examensCourants.find((item) => Number(item.id) === Number(id));
      const groupe = examenSelectionne
        ? examensCourants.filter((item) => cleGroupeDecharge(item) === cleGroupeDecharge(examenSelectionne))
        : [];
      const { data } = await api.get(
        `/decharges/${groupe.length > 1 ? 'groupe' : 'examen'}/${id}`
      );
      setDetail(data);
      const compteurs = data.examen.groupe_decharge
        ? compteursDechargesGroupe(data)
        : new Map([[Number(id), data.etapes.filter((etape) => etape.signature).length]]);
      setExamens((actuels) => actuels.map((examen) => (
        compteurs.has(Number(examen.id))
          ? { ...examen, decharges_signees: compteurs.get(Number(examen.id)) }
          : examen
      )));
      const prochaine = data.etapes.find((etape) => etape.etat === 'a_corriger')
        || data.etapes.find((etape) => etape.etat === 'a_signer');
      setEnveloppesComptees(prochaine?.enveloppes_attendues == null ? '' : String(prochaine.enveloppes_attendues));
      setSignaturePrete(false);
      return data;
    } catch (erreur) {
      setDetail(null);
      setMessage({
        type: 'err',
        texte: t(erreur.response?.data?.erreur || 'Impossible de charger le circuit de décharge.'),
      });
      return null;
    } finally {
      setChargementDetail(false);
    }
  }, [t]);

  useEffect(() => {
    let actif = true;
    if (!idExamenActif) {
      return () => { actif = false; };
    }
    async function charger() {
      setChargementDetail(true);
      try {
        const examensCourants = examensRef.current;
        const examenSelectionne = examensCourants.find((item) => Number(item.id) === Number(idExamenActif));
        const groupe = examenSelectionne
          ? examensCourants.filter((item) => cleGroupeDecharge(item) === cleGroupeDecharge(examenSelectionne))
          : [];
        const { data } = await api.get(
          `/decharges/${groupe.length > 1 ? 'groupe' : 'examen'}/${idExamenActif}`
        );
        if (!actif) return;
        setDetail(data);
        const compteurs = data.examen.groupe_decharge
          ? compteursDechargesGroupe(data)
          : new Map([[Number(idExamenActif), data.etapes.filter((etape) => etape.signature).length]]);
        setExamens((actuels) => actuels.map((examen) => (
          compteurs.has(Number(examen.id))
            ? { ...examen, decharges_signees: compteurs.get(Number(examen.id)) }
            : examen
        )));
        const prochaine = data.etapes.find((etape) => etape.etat === 'a_corriger')
          || data.etapes.find((etape) => etape.etat === 'a_signer');
        setEnveloppesComptees(prochaine?.enveloppes_attendues == null ? '' : String(prochaine.enveloppes_attendues));
        setSignaturePrete(false);
      } catch (erreur) {
        if (actif) {
          setDetail(null);
          setMessage({
            type: 'err',
            texte: t(erreur.response?.data?.erreur || 'Impossible de charger le circuit de décharge.'),
          });
        }
      } finally {
        if (actif) setChargementDetail(false);
      }
    }
    charger();
    return () => {
      actif = false;
    };
  }, [idExamenActif, t]);

  useEffect(() => {
    if (!etapeFormulaire || !signatureRef.current) {
      padRef.current = null;
      return undefined;
    }
    const canvas = signatureRef.current;
    const pad = new SignaturePad(canvas, {
      backgroundColor: '#f1f4f9',
      penColor: '#173f2b',
      minWidth: 0.8,
      maxWidth: 2.2,
    });
    padRef.current = pad;
    const redimensionner = () => {
      const ratio = Math.max(window.devicePixelRatio || 1, 1);
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const contenu = pad.isEmpty() ? null : pad.toData();
      canvas.width = rect.width * ratio;
      canvas.height = rect.height * ratio;
      const contexte = canvas.getContext('2d');
      contexte?.scale(ratio, ratio);
      pad.clear();
      if (contenu) pad.fromData(contenu);
    };
    redimensionner();
    window.addEventListener('resize', redimensionner);
    return () => {
      window.removeEventListener('resize', redimensionner);
      pad.off();
      padRef.current = null;
    };
  }, [idExamenActif, etapeFormulaire]);

  async function actualiser() {
    if (idExamenActif) await chargerDetail(idExamenActif);
  }

  async function signerEtape(event) {
    event.preventDefault();
    if (!signaturePeutEtreEnregistree) {
      setMessage({ type: 'err', texte: t('Le nombre d’enveloppes doit correspondre au transfert précédent avant la signature.') });
      return;
    }
    if (!idExamenActif || !etapeFormulaire || !padRef.current || padRef.current.isEmpty()) {
      setMessage({ type: 'err', texte: t('La signature manuscrite est obligatoire.') });
      return;
    }
    const enveloppesCompteesNombre = Number(enveloppesComptees);
    if (!modeModification
      && (!Number.isInteger(enveloppesCompteesNombre) || enveloppesCompteesNombre < minEnveloppes)) {
      setMessage({ type: 'err', texte: t('Le nombre d’enveloppes doit être au moins égal à un.') });
      return;
    }
    setEnregistrement(true);
    setMessage(null);
    try {
      const signatureImage = padRef.current.toDataURL('image/png');
      const chemin = detailActif.examen.groupe_decharge
        ? `/decharges/groupe/${idExamenActif}/signer`
        : `/decharges/examen/${idExamenActif}/signer`;
      const donnees = {
        ordre: etapeFormulaire.ordre,
        examen_id: etapeFormulaire.examen_id,
        signature: signatureImage,
      };
      if (!modeModification) donnees.enveloppes_comptees = enveloppesCompteesNombre;
      const { data } = modeModification
        ? await api.put(chemin, donnees)
        : await api.post(chemin, donnees);
      setEtapeModificationId(null);
      setMessage({ type: 'ok', texte: t(data.message || 'Décharge signée et enregistrée.') });
      await chargerDetail(idExamenActif);
    } catch (erreur) {
      setMessage({
        type: 'err',
        texte: t(erreur.response?.data?.erreur || 'Impossible d’enregistrer la décharge.'),
      });
    } finally {
      setEnregistrement(false);
    }
  }

  async function retournerEtapePrecedente() {
    if (!idExamenActif || !etapeActive || !signaturePrecedente ||
        ecartSaisi === null || ecartSaisi === 0 || correctionActive) return;
    setEnregistrement(true);
    setMessage(null);
    try {
      const chemin = detailActif.examen.groupe_decharge
        ? `/decharges/groupe/${idExamenActif}/retour`
        : `/decharges/examen/${idExamenActif}/retour`;
      const { data } = await api.post(chemin, {
        ordre: etapeActive.ordre,
        enveloppes_comptees: enveloppesCompteesNombre,
      });
      setMessage({
        type: 'ok',
        texte: `${data.message} ${data.signataire}.`,
      });
      await chargerDetail(idExamenActif);
    } catch (erreur) {
      setMessage({
        type: 'err',
        texte: t(erreur.response?.data?.erreur || 'Impossible de renvoyer la signature précédente.'),
      });
    } finally {
      setEnregistrement(false);
    }
  }

  function effacerSignature() {
    padRef.current?.clear();
    setSignaturePrete(false);
  }

  function modifierEtape(etape) {
    setEtapeModificationId(`${idExamenActif}:${identifiantEtape(etape)}`);
    setEnveloppesComptees(String(etape.enveloppes_comptees ?? ''));
    padRef.current?.clear();
    setSignaturePrete(false);
    setMessage(null);
  }

  return (
    <div className="pr decharges-page">
      {message && (
        <Notification
          key={`${message.type}-${message.texte}`}
          type={message.type}
          message={t(message.texte)}
          onClose={() => setMessage(null)}
        />
      )}

      <section className="dc-section">
        <div className="dc-section-entete">
          <div>
            <h4>{t('Examens terminés')}</h4>
            <span>
              {t('La décharge est disponible après la clôture des présences.')}
              {semestre && ` · ${semestre}`}
            </span>
          </div>
          <div className="dc-session-outils">
            <div className="dc-session-selecteur tb-action tb-selecteur" ref={sessionMenuRef}>
              <button
                type="button"
                className="tb-selecteur-declencheur"
                aria-label={t('Choisir une session')}
                aria-haspopup="dialog"
                aria-expanded={sessionMenuOuvert}
                onClick={() => setSessionMenuOuvert((ouvert) => !ouvert)}
              >
                <span><small>{t('Session')}</small><strong>{t(typeSession === 'normale' ? 'Normale' : 'Rattrapage')}</strong></span>
                <span className="tb-selecteur-chevron">
                  <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m2.5 4.5 3.5 3 3.5-3" />
                  </svg>
                </span>
              </button>
              {sessionMenuOuvert && (
                <div className="tb-popover tb-selection-menu dc-session-menu" role="dialog" aria-label={t('Choisir une session')}>
                  <b>{t('Choisir une session')}</b>
                  <div className="tb-profil-actions">
                    {['normale', 'rattrapage'].map((valeur) => (
                      <button
                        type="button"
                        key={valeur}
                        className="tb-selection-option"
                        aria-pressed={typeSession === valeur}
                        onClick={() => {
                          setTypeSession(valeur);
                          setSessionMenuOuvert(false);
                        }}
                      >
                        <span>{t(valeur === 'normale' ? 'Normale' : 'Rattrapage')}</span>
                        {typeSession === valeur && <small>{t('Active')}</small>}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <span className="dc-compte">{examensFiltres.length} / {examensSelonDate.length} {t('examen(s)')}</span>
          </div>
        </div>

        <div className="dc-outils">
          <div className="dc-recherche-conteneur">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-4-4" />
            </svg>
            <label className="dc-recherche">
              <input
                type="search"
                value={recherche}
                onChange={(event) => setRecherche(event.target.value)}
                placeholder={t('Rechercher par matière, enseignant, parcours ou niveau…')}
                aria-label={t('Rechercher par matière, enseignant, parcours ou niveau…')}
              />
              {recherche && (
                <button type="button" onClick={() => setRecherche('')} aria-label={t('Effacer la recherche')}>×</button>
              )}
            </label>
          </div>
          <div className="dc-filtres" ref={filtreRef}>
            <div className="dc-filtre">
              <button
                type="button"
                className={`dc-filtre-bouton ${aujourdhuiUniquement || niveauxFiltres.length || parcoursFiltres.length ? 'actif' : ''}`}
                aria-label={t('Filtrer par date, niveau et parcours')}
                aria-expanded={filtreOuvert === 'tout'}
                aria-haspopup="dialog"
                onClick={() => setFiltreOuvert((ouvert) => ouvert === 'tout' ? null : 'tout')}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 6h16M7 12h10m-7 6h4" />
                  <circle cx="8" cy="6" r="1.5" fill="currentColor" stroke="none" />
                  <circle cx="15" cy="12" r="1.5" fill="currentColor" stroke="none" />
                  <circle cx="11" cy="18" r="1.5" fill="currentColor" stroke="none" />
                </svg>
                <span>{t('Filtrer')}</span>
                {(Number(aujourdhuiUniquement) + niveauxFiltres.length + parcoursFiltres.length) > 0 && (
                  <span className="dc-filtre-compte">{Number(aujourdhuiUniquement) + niveauxFiltres.length + parcoursFiltres.length}</span>
                )}
              </button>
              {filtreOuvert === 'tout' && (
                <div className="dc-filtre-menu dc-filtre-menu-complet" role="dialog" aria-label={t('Filtrer par date, niveau et parcours')}>
                  <div className="dc-filtre-groupe">
                    <span className="dc-filtre-titre">{t('Date')}</span>
                    <select
                      className="dc-filtre-select"
                      value={aujourdhuiUniquement ? 'aujourdhui' : ''}
                      aria-label={t('Date')}
                      onChange={(event) => setAujourdhuiUniquement(event.target.value === 'aujourdhui')}
                    >
                      <option value="">{t('Toutes les dates')}</option>
                      <option value="aujourdhui">{t('Aujourd’hui')}</option>
                    </select>
                  </div>
                  <div className="dc-filtre-groupe">
                    <span className="dc-filtre-titre">{t('Niveau')}</span>
                    <select
                      className="dc-filtre-select"
                      value={niveauxFiltres[0] || ''}
                      aria-label={t('Niveau')}
                      onChange={(event) => {
                        const prochainsNiveaux = event.target.value ? [event.target.value] : [];
                        setNiveauxFiltres(prochainsNiveaux);
                        const optionsDisponibles = optionsParcoursDecharges(
                          examensSelonDate,
                          prochainsNiveaux,
                          locale
                        );
                        const valeursDisponibles = new Set(optionsDisponibles.map((option) => option.valeur));
                        setParcoursFiltres((actifs) => actifs.filter((parcours) => (
                          valeursDisponibles.has(parcours)
                            || examensSelonDate.some((examen) => (
                              (!prochainsNiveaux.length || prochainsNiveaux.includes(examen.niveau))
                              && (parcours === examen.parcours
                                || parcours === `${examen.niveau}:${examen.parcours}`
                                || parcours === `PARCOURS:${examen.parcours}`)
                            ))
                        )));
                      }}
                    >
                      <option value="">{t('Tous les niveaux')}</option>
                      {niveaux.map((niveau) => <option key={niveau} value={niveau}>{niveau}</option>)}
                    </select>
                  </div>
                  <div className="dc-filtre-groupe">
                    <span className="dc-filtre-titre">{t('Parcours')}</span>
                    <select
                      className="dc-filtre-select"
                      value={parcoursFiltres[0] || ''}
                      aria-label={t('Parcours')}
                      onChange={(event) => setParcoursFiltres(event.target.value ? [event.target.value] : [])}
                    >
                      <option value="">{t('Tous les parcours')}</option>
                      {parcoursOptions.map((parcours) => (
                        <option key={parcours.valeur} value={parcours.valeur}>{parcours.libelle}</option>
                      ))}
                    </select>
                  </div>
                  {(aujourdhuiUniquement || niveauxFiltres.length + parcoursFiltres.length > 0) && (
                    <button
                      type="button"
                      className="dc-filtre-effacer"
                      onClick={() => {
                        setAujourdhuiUniquement(false);
                        setNiveauxFiltres([]);
                        setParcoursFiltres([]);
                        setFiltreOuvert(null);
                      }}
                    >
                      {t('Tout effacer')}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {chargement ? (
          <div className="dc-vide">{t('Chargement des examens…')}</div>
        ) : examensFiltres.length ? (
          <div className="dc-examens">
            {examensAffiches.map((carte) => {
              const examen = carte.examens[0];
              const statut = statutCarteDecharge(carte);
              const carteActive = carte.examens.some((item) => item.id === examenActif?.id);
              return (
                <article
                  className={`dc-examen ${carteActive ? 'actif' : ''}`}
                  key={carte.cle}
                  role="group"
                  aria-label={examen.matiere}
                  onClick={(event) => {
                    if (event.target.closest('button')) return;
                    const selection = examensFiltres.find((item) => cleGroupeDecharge(item) === carte.cle) || examen;
                    if (selection.id !== examenId) {
                      setDetail(null);
                      setExamenId(selection.id);
                      setMessage(null);
                    }
                  }}
                >
                  <div className="dc-examen-entete">
                    <div className="dc-examen-dates">
                      {carte.dates.map((date) => {
                        const selection = examensFiltres.find((item) => (
                          cleGroupeDecharge(item) === carte.cle && item.date_examen === date
                        )) || carte.examens.find((item) => item.date_examen === date);
                        return (
                          <button
                            type="button"
                            className={`dc-examen-date ${selection.id === examenActif?.id ? 'selectionne' : ''}`}
                            key={date}
                            onClick={() => {
                              if (selection.id !== examenId) {
                                setDetail(null);
                                setExamenId(selection.id);
                                setMessage(null);
                              }
                            }}
                            aria-pressed={selection.id === examenActif?.id}
                            title={dateLocale(date, locale)}
                          >
                            {dateLocale(date, locale)}
                          </button>
                        );
                      })}
                    </div>
                    <div className="dc-examen-etats">
                      {(() => {
                        const libelleStatut = statut === 'terminee'
                          ? 'Déchargé'
                          : statut === 'en-cours' ? 'Décharge en cours' : 'Non déchargé';
                        return (
                          <span
                            className={`dc-examen-marque ${statut}`}
                            aria-label={`${examen.matiere} · ${t(libelleStatut)}`}
                          >
                            <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              {statut === 'terminee'
                                ? <path d="m4 9 3.2 3.2L14 5.5" />
                                : statut === 'en-cours'
                                  ? <path d="M9 3v6l4 2" />
                                  : <path d="M4 9h10" />}
                            </svg>
                            <span className="dc-examen-marque-details">
                              <span>{t(libelleStatut)}</span>
                            </span>
                          </span>
                        );
                      })()}
                    </div>
                  </div>
                  <strong>{examen.matiere}</strong>
                  <span className="dc-examen-classe">
                    {[
                      examen.niveau,
                      libelleParcoursNiveau(examen.niveau, examen.parcours),
                    ].filter(Boolean).join(' · ')}
                  </span>
                  <span className="dc-examen-prof" title={carte.enseignants.join(' · ')}>
                    {carte.enseignants.join(' · ')}
                  </span>
                </article>
              );
            })}
          </div>
        ) : (
        <div className="dc-vide">
          {examensSession.length
            ? t('Les décharges sont disponibles après la fin de chaque examen.')
            : t('Aucun examen terminé pour cette session.')}
          </div>
        )}
      </section>

      {examenActif && (
        <section className="dc-section">
          {chargementDetail ? (
            <div className="dc-vide">{t('Chargement du circuit de décharge…')}</div>
          ) : detailActif ? (
            <>
              <div className="dc-resume">
                <div>
                  <span className="dc-sur-titre">{t('DÉCHARGE DE L’EXAMEN')}</span>
                  <h4>{detailActif.examen.matiere}</h4>
                  <span>
                    {detailActif.examen.niveau}
                    {detailActif.examens?.length > 1 && ` · ${[...new Set(detailActif.examens.map((item) => libelleParcoursNiveau(item.niveau, item.parcours)))].join('/')}`}
                    {detailActif.examens?.length > 1 && ` · ${[...new Set(detailActif.examens.map((item) => `G${String(item.groupe).replace(/^G/i, '')}`))].join('/')}`}
                    {` · ${dateLocale(detailActif.examen.date_examen, locale)}`}
                    {detailActif.examen.enseignant && ` · ${detailActif.examen.enseignant_titre ? `${libelleTitreEnseignant(detailActif.examen.enseignant_titre, t)} ` : ''}${detailActif.examen.enseignant}`}
                  </span>
                  {detailActif.examens?.length > 1 && (
                    <span className="dc-groupe-salles">
                      {detailActif.examens.map((item) => `${item.groupe} · ${libelleSalle(item.salle, t)}`).join('  /  ')}
                    </span>
                  )}
                </div>
                <div className="dc-copies-total">
                  <strong>{detailActif.presents}</strong>
                  <span>{t('étudiants présents')}</span>
                </div>
                <div className={`dc-etat-global ${detailActif.terminee ? 'terminee' : ''}`}>
                  <span className="dc-etat-point" />
                  {detailActif.terminee ? t('Circuit terminé') : `${signaturesManquantes} ${t('signature(s) restante(s)')}`}
                </div>
              </div>

              <div className="dc-etapes">
                {detailActif.etapes.map((etape) => {
                  const examenEtape = detailActif.examens?.find(
                    (item) => Number(item.id) === Number(etape.examen_id)
                  ) || examenActif;
                  const salleDepot = etape.salle || examenEtape?.salle || detailActif.examen.salle;
                  const surveillant = (examenEtape?.surveillants || []).find(
                    (item) => Number(item.id) === Number(etape.surveillant_id)
                  );
                  const titreSignataire = etape.signataire_titre || surveillant?.titre;
                  return (
                    <article className={`dc-etape ${etape.etat}`} key={etape.id || etape.ordre}>
                    <span className="dc-etape-numero">
                      {etape.etat === 'signee' || etape.etat === 'a_corriger' ? (
                        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="m4 10 4 4 8-8" />
                        </svg>
                      ) : etape.numero_affichage || etape.ordre}
                    </span>
                    <div className="dc-etape-contenu">
                      <div className="dc-etape-titre">
                        <div>
                          <span>{t(etape.etape === 'depot' ? 'DÉPÔT' : etape.etape === 'remise' ? 'REMISE' : 'RETOUR')}</span>
                          <h5>
                            {titreEtape(etape, t, titreSignataire)}
                            {etape.etape === 'depot' && salleDepot && ` · ${libelleSalle(salleDepot, t)}`}
                          </h5>
                        </div>
                        <span className={`dc-etat-etape ${etape.etat}`}>
                          {t(etape.etat === 'signee'
                            ? 'Signée'
                            : etape.etat === 'a_corriger'
                              ? 'Retour pour correction'
                              : etape.etat === 'a_signer' ? 'À signer' : 'En attente')}
                        </span>
                      </div>
                      <p>
                        {etape.ordre === 1
                          ? (etape.enveloppes_comptees != null
                            ? `${etape.enveloppes_comptees} ${t('enveloppe(s) déposée(s)')}`
                            : t('Nombre d’enveloppes annoncé au dépôt'))
                          : `${etape.enveloppes_attendues ?? '—'} ${t('enveloppe(s) attendue(s)')}`}
                        {etape.ordre > 1 && (etape.etat === 'signee' || etape.etat === 'a_corriger') && ` · ${etape.enveloppes_comptees} ${t('comptée(s)')}`}
                        {(etape.etat === 'signee' || etape.etat === 'a_corriger') && etape.ecart !== 0 && (
                          <strong className="dc-ecart"> · {t('Écart')} : {etape.ecart > 0 ? '+' : ''}{etape.ecart}</strong>
                        )}
                      </p>
                      {(etape.etat === 'signee' || etape.etat === 'a_corriger') && (
                        <div className="dc-signature-enregistree">
                          {etape.signature && <img src={etape.signature} alt={`${t('Signature de')} ${etape.signataire}`} />}
                          <span>
                            {nomSignataire(etape, titreSignataire, t)}
                            {etape.signe_le && ` · ${new Date(etape.signe_le).toLocaleString(locale)}`}
                          </span>
                          {etape.etat === 'signee' && (
                            <button
                              type="button"
                              className="dc-modifier-signature"
                              onClick={() => modifierEtape(etape)}
                              disabled={enregistrement}
                              aria-label={t('Modifier la signature')}
                              title={t('Modifier la signature')}
                            >
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="m15 5 4 4" />
                                <path d="M4 20l4.3-.9L19 8.4a2.1 2.1 0 0 0-3-3L5.3 16.1 4 20Z" />
                              </svg>
                            </button>
                          )}
                          {etape.etat === 'a_corriger' && (
                            <strong>{t('Signature précédente conservée')}</strong>
                          )}
                        </div>
                      )}
                      {etape.historique?.length > 1 && (
                        <details className="dc-signature-historique">
                          <summary>{t('Historique des signatures')}</summary>
                          {etape.historique.slice(0, -1).map((signature) => (
                            <div className="dc-signature-enregistree" key={`${etape.ordre}-${signature.version}`}>
                              {signature.signature && <img src={signature.signature} alt={`${t('Signature précédente de')} ${etape.signataire}`} />}
                              <span>
                                {nomSignataire(etape, titreSignataire, t)} · {signature.copies_comptees} {t('enveloppe(s) comptée(s)')}
                                {signature.signe_le && ` · ${new Date(signature.signe_le).toLocaleString(locale)}`}
                              </span>
                            </div>
                          ))}
                        </details>
                      )}
                    </div>
                    </article>
                  );
                })}
              </div>

              {detailActif.responsable_decharge_manquant ? (
                <div className="dc-responsable-manquant" role="alert">
                  {t('Aucun surveillant responsable de décharge n’est désigné pour cette salle. Demandez à un administrateur de le choisir dans Affectation avant de signer.')}
                </div>
              ) : detailActif.presents === 0 ? (
                  <div className="dc-vide" role="status">
                    {t('Aucun étudiant présent n’a été enregistré pour cet examen. Aucune décharge ne peut être signée.')}
                </div>
              ) : etapeFormulaire && (
                <form className="dc-formulaire" onSubmit={signerEtape}>
                  <div className="dc-formulaire-entete">
                    <div>
                      <span className="dc-sur-titre">
                        {t(modeModification ? 'MODIFICATION DE SIGNATURE' : 'ÉTAPE À SIGNER')}
                      </span>
                      <h4>{titreEtape(etapeFormulaire, t)}</h4>
                    </div>
                    <span className="dc-attendu">
                      {modeModification
                        ? t('Le nombre d’enveloppes reste inchangé.')
                        : etapeFormulaire.ordre === 1
                          ? t('Le surveillant annonce le nombre d’enveloppes')
                          : `${etapeFormulaire.enveloppes_attendues ?? '—'} ${t('enveloppe(s) attendue(s)')}`}
                    </span>
                  </div>

                  {!modeModification && correctionActive && retourActif && (
                    <div className="dc-retour-alerte" role="status">
                      {t('Étape renvoyée au signataire précédent. La signature existante est conservée.')}
                      {' '}
                      {t('Écart constaté')} : {retourActif.enveloppes_comptees > retourActif.enveloppes_attendues ? '+' : ''}
                      {retourActif.enveloppes_comptees - retourActif.enveloppes_attendues} {t('enveloppe(s)')}.
                    </div>
                  )}

                  {!modeModification && (
                    <>
                      <label className="dc-champ-copies">
                        {t('Enveloppes réellement comptées')}
                        <input
                          type="number"
                          min={minEnveloppes}
                          step="1"
                          required
                          value={enveloppesComptees}
                          onChange={(event) => setEnveloppesComptees(event.target.value)}
                        />
                      </label>
                      <p className={`dc-aide-ecart ${ecartSaisi && ecartSaisi !== 0 ? 'erreur' : ''}`}>
                        {ecartSaisi === null
                          ? t('Indique le nombre réellement compté.')
                          : ecartSaisi === 0
                            ? t(etapeFormulaire.ordre === 1
                              ? 'Au moins une enveloppe est annoncée ; le comptage sera vérifié au transfert.'
                              : 'Le nombre correspond aux enveloppes attendues.')
                            : `${t('Écart')} : ${ecartSaisi > 0 ? '+' : ''}${ecartSaisi} ${t('enveloppe(s)')} — ${t('la signature est bloquée')}.`}
                      </p>
                    </>
                  )}

                  <div className="dc-zone-signature">
                    <div className="dc-signature-entete">
                      <label htmlFor="dc-signature">{t('Signature de')} {etapeFormulaire.signataire}</label>
                      <button type="button" onClick={effacerSignature} disabled={!signaturePrete}>{t('Effacer')}</button>
                    </div>
                    <canvas
                      ref={signatureRef}
                      id="dc-signature"
                      className="dc-canvas"
                      aria-label={`${t('Zone de signature de')} ${etapeFormulaire.signataire}`}
                      onPointerUp={() => {
                        const pad = padRef.current;
                        const signee = Boolean(pad && !pad.isEmpty());
                        setSignaturePrete(signee);
                      }}
                    />
                  </div>

                  <div className="dc-formulaire-pied">
                    <span>
                      {signaturePeutEtreEnregistree
                        ? t(modeModification
                          ? 'Remplacez la signature manuscrite ; le comptage reste inchangé.'
                          : 'Le comptage des enveloppes est valide. La signature peut être recueillie.')
                        : t('La signature est possible uniquement lorsque les nombres d’enveloppes correspondent.')}
                    </span>
                    {!modeModification && !correctionActive && signaturePrecedente && ecartSaisi !== null && ecartSaisi !== 0 && (
                      <button
                        type="button"
                        className="dc-retour-bouton"
                        onClick={retournerEtapePrecedente}
                        disabled={enregistrement}
                      >
                        {t('Renvoyer à la signature précédente')}
                      </button>
                    )}
                    {modeModification && (
                      <button
                        type="button"
                        className="dc-retour-bouton"
                        onClick={() => {
                          setEtapeModificationId(null);
                          setSignaturePrete(false);
                        }}
                        disabled={enregistrement}
                      >
                        {t('Annuler')}
                      </button>
                    )}
                    <button type="submit" className="pr-btn dc-signer" disabled={enregistrement || !signaturePrete || !signaturePeutEtreEnregistree}>
                      {t(enregistrement
                        ? 'Enregistrement…'
                        : modeModification
                          ? 'Enregistrer la nouvelle signature'
                          : 'Signer et valider la décharge')}
                    </button>
                  </div>
                </form>
              )}

              {detailActif.terminee && (
                <div className="dc-terminee">
                  <span aria-hidden="true">✓</span>
                  Toutes les étapes de transfert ont été signées.
                </div>
              )}
            </>
          ) : (
            <div className="dc-vide">
              <span>{t('Cet examen n’a pas encore de circuit de décharge.')}</span>
              <button type="button" className="pr-outil" onClick={actualiser}>{t('Réessayer')}</button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
