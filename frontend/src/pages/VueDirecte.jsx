import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from '../services/api';
import { useAnnee } from '../context/AnneeContext';
import { useLanguage } from '../context/LanguageContext';
import { formaterMatricule, libelleParcours } from '../constantes';
import Notification from '../components/Notification';
import usePersistedState from '../usePersistedState';
import usePageSearch from '../usePageSearch';
import '../components/PageReferentiel.css';
import './VueDirecte.css';

let faceApiPromise;

function chargerFaceApi() {
  if (!faceApiPromise) {
    faceApiPromise = import('@vladmandic/face-api')
      .then(async (faceapi) => {
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri('/models'),
          faceapi.nets.faceLandmark68Net.loadFromUri('/models'),
          faceapi.nets.faceRecognitionNet.loadFromUri('/models'),
        ]);
        return faceapi;
      })
      .catch((erreur) => {
        faceApiPromise = null;
        throw erreur;
      });
  }
  return faceApiPromise;
}

function distanceFaciale(a, b) {
  let somme = 0;
  for (let i = 0; i < a.length; i++) somme += (a[i] - b[i]) ** 2;
  return Math.sqrt(somme);
}

function trouverEtudiantReconnu(descripteur, empreintes) {
  const distances = new Map();
  for (const empreinte of empreintes) {
    const distance = distanceFaciale(descripteur, empreinte.descripteur);
    const actuelle = distances.get(empreinte.etudiant_id);
    if (!actuelle || distance < actuelle.distance) {
      distances.set(empreinte.etudiant_id, { ...empreinte, distance });
    }
  }
  const classees = [...distances.values()].sort((a, b) => a.distance - b.distance);
  if (!classees.length || classees[0].distance > 0.48) return null;
  if (classees[1] && classees[1].distance - classees[0].distance < 0.04) return null;
  return classees[0];
}

const phaseTexte = {
  a_venir: 'À venir',
  en_cours: 'En cours',
  cloture: 'Clôture',
  terminee: 'Terminée',
};

function instantExamen(examen, heure) {
  return new Date(`${examen.date_examen}T${heure}:00`).getTime();
}

function phaseExamen(examen, maintenant) {
  const debut = instantExamen(examen, examen.heure_debut);
  const fin = instantExamen(examen, examen.heure_fin);
  if (maintenant < debut) return 'a_venir';
  if (maintenant <= fin) return 'en_cours';
  if (maintenant < fin + 20 * 60 * 1000) return 'cloture';
  return 'terminee';
}

function heureArretCamera(examen, locale) {
  const fin = new Date(instantExamen(examen, examen.heure_fin) + 20 * 60 * 1000);
  return fin.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
}

function dureeRestante(duree) {
  const secondes = Math.max(0, Math.ceil(duree / 1000));
  const heures = Math.floor(secondes / 3600);
  const minutes = Math.floor((secondes % 3600) / 60);
  const secondesRestantes = secondes % 60;
  return heures
    ? `${heures} h ${String(minutes).padStart(2, '0')} min`
    : `${minutes} min ${String(secondesRestantes).padStart(2, '0')} s`;
}

function libelleClasse(examen) {
  return `${examen.niveau} · ${libelleParcours(examen.parcours)} · ${examen.groupe}`;
}

function geometrieVisage(detection, video) {
  const { x, y, width, height } = detection.detection.box;
  const machoire = detection.landmarks.getJawOutline();
  const px = (valeur) => (valeur / video.videoWidth) * 100;
  const py = (valeur) => (valeur / video.videoHeight) * 100;
  const contour = [
    `M ${px(machoire[0].x)} ${py(machoire[0].y)}`,
    `C ${px(x + width * 0.08)} ${py(y + height * 0.16)}, ${px(x + width * 0.2)} ${py(y)}, ${px(x + width / 2)} ${py(y)}`,
    `C ${px(x + width * 0.8)} ${py(y)}, ${px(x + width * 0.92)} ${py(y + height * 0.16)}, ${px(machoire[machoire.length - 1].x)} ${py(machoire[machoire.length - 1].y)}`,
    ...machoire.slice(0, -1).reverse().map((point) => `L ${px(point.x)} ${py(point.y)}`),
    'Z',
  ].join(' ');
  return {
    left: `${px(x)}%`,
    top: `${py(y)}%`,
    width: `${px(width)}%`,
    height: `${py(height)}%`,
    contour,
  };
}

function dateLocale(date, locale) {
  return new Date(`${date}T00:00:00`).toLocaleDateString(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

export default function VueDirecte() {
  const { t, locale } = useLanguage();
  const { annee } = useAnnee();
  const [examens, setExamens] = useState([]);
  const [examenId, setExamenId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [recherche, setRecherche] = usePersistedState('filtres:vue-directe:recherche', '');
  usePageSearch(setRecherche);
  const [filtres, setFiltres] = useState({ salle: '', matiere: '', niveau: '', parcours: '' });
  const [filtresOuverts, setFiltresOuverts] = useState(false);
  const [anneeChargeeId, setAnneeChargeeId] = useState(null);
  const [instantCourant, setInstantCourant] = useState(() => Date.now());
  const [fluxCamera, setFluxCamera] = useState(null);
  const [empreintes, setEmpreintes] = useState([]);
  const [chargementCamera, setChargementCamera] = useState(false);
  const [etatReconnaissance, setEtatReconnaissance] = useState('Caméra arrêtée');
  const [visagesDetectes, setVisagesDetectes] = useState([]);
  const [message, setMessage] = useState(null);
  const videoRef = useRef(null);
  const fluxRef = useRef(null);
  const faceApiRef = useRef(null);
  const analyseEnCoursRef = useRef(false);
  const dejaReconnuRef = useRef(new Set());
  const demarrageAutoExamenRef = useRef(null);
  const examenIdPrecedentRef = useRef(examenId);
  const filtresRef = useRef(null);

  const arreterCamera = useCallback(() => {
    fluxRef.current?.getTracks().forEach((track) => track.stop());
    fluxRef.current = null;
    setFluxCamera(null);
    setVisagesDetectes([]);
    analyseEnCoursRef.current = false;
    dejaReconnuRef.current.clear();
    setEtatReconnaissance('Caméra arrêtée');
  }, []);

  useEffect(() => () => {
    fluxRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  useEffect(() => {
    const intervalle = window.setInterval(() => setInstantCourant(Date.now()), 1000);
    return () => window.clearInterval(intervalle);
  }, []);

  useEffect(() => {
    if (!videoRef.current || !fluxCamera) return;
    videoRef.current.srcObject = fluxCamera;
    videoRef.current.play().catch((erreur) => {
      setMessage({
        type: 'err',
        texte: `Impossible de lire le flux caméra : ${erreur.message}`,
      });
    });
  }, [fluxCamera]);

  const chargement = Boolean(annee?.id) && anneeChargeeId !== annee.id;
  const examensAffiches = useMemo(
    () => anneeChargeeId === annee?.id
      ? examens.filter((carte) => phaseExamen(carte.examen, instantCourant) !== 'terminee')
      : [],
    [annee?.id, anneeChargeeId, examens, instantCourant]
  );
  const sallesDisponibles = useMemo(
    () => [...new Set(examensAffiches.map((carte) => carte.examen.salle).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, locale, { numeric: true })),
    [examensAffiches, locale]
  );
  const matieresDisponibles = useMemo(
    () => [...new Set(examensAffiches.map((carte) => carte.examen.matiere).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, locale)),
    [examensAffiches, locale]
  );
  const niveauxDisponibles = useMemo(
    () => [...new Set(examensAffiches.map((carte) => carte.examen.niveau).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, locale, { numeric: true })),
    [examensAffiches, locale]
  );
  const parcoursDisponibles = useMemo(
    () => [...new Set(examensAffiches
      .filter((carte) => !filtres.niveau || carte.examen.niveau === filtres.niveau)
      .map((carte) => carte.examen.parcours)
      .filter(Boolean))]
      .sort((a, b) => libelleParcours(a).localeCompare(libelleParcours(b), locale)),
    [examensAffiches, filtres.niveau, locale]
  );
  const examensFiltres = useMemo(
    () => examensAffiches.filter(({ examen }) => (
      (!filtres.salle || examen.salle === filtres.salle) &&
      (!filtres.matiere || examen.matiere === filtres.matiere) &&
      (!filtres.niveau || examen.niveau === filtres.niveau) &&
      (!filtres.parcours || examen.parcours === filtres.parcours)
    )),
    [examensAffiches, filtres]
  );
  const nombreFiltresActifs = Object.values(filtres).filter(Boolean).length;
  const carteActive = examensAffiches.find((carte) => carte.examen.id === examenId);
  const phaseActive = carteActive ? phaseExamen(carteActive.examen, instantCourant) : null;
  const debutActif = carteActive ? instantExamen(carteActive.examen, carteActive.examen.heure_debut) : null;
  const finPresenceActive = carteActive
    ? instantExamen(carteActive.examen, carteActive.examen.heure_fin) + 20 * 60 * 1000
    : null;
  const detailActif = carteActive && detail?.examen.id === examenId ? detail : null;
  const etudiantsFiltres = useMemo(() => {
    const terme = recherche.trim().toLocaleLowerCase('fr');
    if (!terme) return detailActif?.liste || [];
    return (detailActif?.liste || []).filter((etudiant) =>
      `${etudiant.nom} ${etudiant.matricule}`.toLocaleLowerCase('fr').includes(terme)
    );
  }, [detailActif, recherche]);
  const presents = detailActif?.liste.filter((etudiant) => etudiant.present).length || 0;

  useEffect(() => {
    if (!examenId || examensAffiches.some((carte) => carte.examen.id === examenId)) return undefined;
    const prochain = examensAffiches.find((carte) => (
      ['en_cours', 'cloture'].includes(phaseExamen(carte.examen, instantCourant))
    )) || examensAffiches[0];
    const minuterie = window.setTimeout(() => {
      arreterCamera();
      setEmpreintes([]);
      setDetail(null);
      setExamenId(prochain?.examen.id || null);
    }, 0);
    return () => window.clearTimeout(minuterie);
  }, [arreterCamera, examenId, examensAffiches, instantCourant]);

  useEffect(() => {
    if (!filtresOuverts) return undefined;
    const fermerExterieur = (event) => {
      if (!filtresRef.current?.contains(event.target)) setFiltresOuverts(false);
    };
    const fermerEchap = (event) => {
      if (event.key === 'Escape') setFiltresOuverts(false);
    };
    document.addEventListener('pointerdown', fermerExterieur);
    window.addEventListener('keydown', fermerEchap);
    return () => {
      document.removeEventListener('pointerdown', fermerExterieur);
      window.removeEventListener('keydown', fermerEchap);
    };
  }, [filtresOuverts]);

  useEffect(() => {
    if (examenIdPrecedentRef.current === examenId) return undefined;
    examenIdPrecedentRef.current = examenId;
    if (!fluxRef.current) return undefined;

    const minuterie = window.setTimeout(() => {
      arreterCamera();
      setEmpreintes([]);
    }, 0);
    return () => window.clearTimeout(minuterie);
  }, [examenId, arreterCamera]);

  useEffect(() => {
    let actif = true;
    async function chargerExamens() {
      try {
        const { data } = await api.get('/presences/direct', {
          params: { annee_id: annee?.id, date: new Date().toLocaleDateString('sv-SE') },
        });
        if (!actif) return;
        setExamens(data);
        setAnneeChargeeId(annee.id);
        setExamenId((actuel) => {
          if (data.some((carte) => carte.examen.id === actuel)) return actuel;
          return data.find((carte) => carte.phase === 'en_cours')?.examen.id
            || data.find((carte) => carte.phase === 'cloture')?.examen.id
            || data[0]?.examen.id
            || null;
        });
      } catch (erreur) {
        if (actif) {
          setAnneeChargeeId(annee.id);
          setMessage({
            type: 'err',
            texte: erreur.response?.data?.erreur || 'Impossible de charger les examens du jour.',
          });
        }
      }
    }

    if (!annee?.id) {
      return () => {
        actif = false;
      };
    }

    chargerExamens();
    const intervalle = window.setInterval(chargerExamens, 15000);
    return () => {
      actif = false;
      window.clearInterval(intervalle);
    };
  }, [annee?.id]);

  useEffect(() => {
    let actif = true;
    if (!examenId) {
      return () => {
        actif = false;
      };
    }

    async function chargerDetail() {
      try {
        const { data } = await api.get(`/presences/examen/${examenId}`);
        if (actif) setDetail(data);
      } catch (erreur) {
        if (actif) {
          setMessage({
            type: 'err',
            texte: erreur.response?.data?.erreur || 'Impossible de charger la liste des étudiants.',
          });
        }
      }
    }

    chargerDetail();
    const intervalle = window.setInterval(chargerDetail, 15000);
    return () => {
      actif = false;
      window.clearInterval(intervalle);
    };
  }, [examenId]);

  const chargerEmpreintes = useCallback(async (examenId) => {
    const { data } = await api.get('/etudiants/empreintes', { params: { examen_id: examenId } });
    const valides = data.flatMap((empreinte) => {
      let descripteur = empreinte.descripteur;
      if (typeof descripteur === 'string') {
        try {
          descripteur = JSON.parse(descripteur);
        } catch {
          return [];
        }
      }
      if (!Array.isArray(descripteur) || descripteur.length !== 128 ||
          !descripteur.every(Number.isFinite)) return [];
      return [{
        etudiant_id: empreinte.etudiant_id,
        nom: empreinte.nom,
        matricule: empreinte.matricule,
        descripteur,
      }];
    });
    setEmpreintes(valides);
    return valides;
  }, []);

  function selectionnerExamen(id) {
    arreterCamera();
    setEmpreintes([]);
    setExamenId(id);
  }

  const demarrerCamera = useCallback(async () => {
    if (!carteActive || !['en_cours', 'cloture'].includes(phaseActive)) {
      setMessage({ type: 'err', texte: 'Le pointage est disponible jusqu’à 20 minutes après la fin prévue de l’examen.' });
      return;
    }
    setChargementCamera(true);
    setMessage(null);
    try {
      const faceapi = faceApiRef.current || await chargerFaceApi();
      faceApiRef.current = faceapi;
      if (!['en_cours', 'cloture'].includes(phaseExamen(carteActive.examen, Date.now()))) {
        throw new Error('La période de pointage est terminée.');
      }
      let references = empreintes;
      if (!references.length) references = await chargerEmpreintes(carteActive.examen.id);
      if (!references.length) {
        throw new Error('Aucun étudiant admissible enrôlé avec une empreinte faciale valide pour cet examen.');
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Caméra indisponible dans ce contexte.');
      }
      const flux = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      if (!['en_cours', 'cloture'].includes(phaseExamen(carteActive.examen, Date.now()))) {
        flux.getTracks().forEach((track) => track.stop());
        return;
      }
      arreterCamera();
      fluxRef.current = flux;
      setFluxCamera(flux);
      setEtatReconnaissance('Recherche de visage…');
    } catch (erreur) {
      const texte = erreur.name === 'NotAllowedError'
        ? 'Accès à la caméra impossible.'
        : erreur.name === 'NotFoundError'
          ? 'Aucune caméra n’a été détectée sur cet appareil.'
          : erreur.message || 'Impossible de démarrer la reconnaissance faciale.';
      setMessage({ type: 'err', texte });
    } finally {
      setChargementCamera(false);
    }
  }, [carteActive, phaseActive, empreintes, chargerEmpreintes, arreterCamera]);

  useEffect(() => {
    if (!carteActive || !['en_cours', 'cloture'].includes(phaseActive) ||
        fluxCamera || chargementCamera || demarrageAutoExamenRef.current === examenId) return undefined;

    const minuterie = window.setTimeout(() => {
      demarrageAutoExamenRef.current = examenId;
      demarrerCamera();
    }, 0);
    return () => window.clearTimeout(minuterie);
  }, [carteActive, phaseActive, examenId, fluxCamera, chargementCamera, demarrerCamera]);

  useEffect(() => {
    if (!fluxCamera || !carteActive || !faceApiRef.current) return undefined;
    if (!['en_cours', 'cloture'].includes(phaseActive)) {
      const minuterie = window.setTimeout(arreterCamera, 0);
      return () => window.clearTimeout(minuterie);
    }
    let actif = true;
    const intervalle = window.setInterval(async () => {
      const video = videoRef.current;
      if (!actif || analyseEnCoursRef.current || !video ||
          video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
      analyseEnCoursRef.current = true;
      try {
        const faceapi = faceApiRef.current;
        const detections = await faceapi
          .detectAllFaces(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 }))
          .withFaceLandmarks()
          .withFaceDescriptors();
        if (!actif) return;
        setVisagesDetectes(detections.map((detection) => geometrieVisage(detection, video)));
        if (detections.length > 1) {
          setEtatReconnaissance('Plusieurs visages détectés.');
          return;
        }
        if (!detections.length) {
          setEtatReconnaissance('Aucun visage détecté.');
          return;
        }
        const reconnu = trouverEtudiantReconnu(Array.from(detections[0].descriptor), empreintes);
        if (!reconnu) {
          setEtatReconnaissance('Visage non reconnu.');
          return;
        }
        if (dejaReconnuRef.current.has(reconnu.etudiant_id)) {
          setEtatReconnaissance(`${reconnu.nom} reconnu`);
          return;
        }
        const etudiantDejaPresent = detailActif?.liste.some(
          (etudiant) => etudiant.etudiant_id === reconnu.etudiant_id && etudiant.present
        );
        if (etudiantDejaPresent) {
          dejaReconnuRef.current.add(reconnu.etudiant_id);
          setEtatReconnaissance(`${reconnu.nom} est déjà marqué présent`);
          return;
        }

        const { data } = await api.post('/presences/reconnaissance', {
          examen_id: examenId,
          etudiant_id: reconnu.etudiant_id,
        });
        if (!actif) return;
        dejaReconnuRef.current.add(reconnu.etudiant_id);
        setEtatReconnaissance(data.deja_present
          ? `${reconnu.nom} est déjà marqué présent`
          : `${reconnu.nom} reconnu — présence enregistrée`);
        setMessage({
          type: 'ok',
          texte: data.deja_present
            ? `${reconnu.nom} était déjà marqué présent.`
            : `Visage reconnu : présence enregistrée pour ${reconnu.nom}.`,
        });
        try {
          const [{ data: nouveauDetail }, { data: nouvellesCartes }] = await Promise.all([
            api.get(`/presences/examen/${examenId}`),
            api.get('/presences/direct', {
              params: { annee_id: annee?.id, date: new Date().toLocaleDateString('sv-SE') },
            }),
          ]);
          if (actif) {
            setDetail(nouveauDetail);
            setExamens(nouvellesCartes);
          }
        } catch (erreurActualisation) {
          if (actif) {
            setMessage({
              type: 'err',
              texte: `Présence enregistrée, mais l’affichage n’a pas pu être actualisé : ${
                erreurActualisation.response?.data?.erreur || 'erreur de chargement.'
              }`,
            });
          }
        }
      } catch (erreur) {
        if (actif) {
          setEtatReconnaissance('Erreur de reconnaissance');
          setMessage({
            type: 'err',
            texte: erreur.response?.data?.erreur || erreur.message || 'La reconnaissance faciale a échoué.',
          });
        }
      } finally {
        analyseEnCoursRef.current = false;
      }
    }, 900);
    return () => {
      actif = false;
      window.clearInterval(intervalle);
      analyseEnCoursRef.current = false;
    };
  }, [fluxCamera, carteActive, phaseActive, empreintes, detailActif, examenId, annee?.id, arreterCamera]);

  if (!annee?.id) {
    return (
      <div className="pr vd">
        <div className="vd-vide">{t('Aucune année sélectionnée')}</div>
      </div>
    );
  }

  return (
    <div className="pr vd">
      <header className="vd-entete">
        <div className="vd-entete-icone" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="6" width="13" height="12" rx="2" />
            <path d="m16 10 5-3v10l-5-3" />
            <circle cx="9.5" cy="12" r="2" />
          </svg>
        </div>
        <div>
          <h3>{t('Reconnaissance faciale en direct')}</h3>
          <p>{t('La caméra reconnaît les visages enrôlés et enregistre automatiquement les présences.')}</p>
        </div>
        <span className={`vd-en-direct ${fluxCamera ? 'active' : ''}`}><i /> {t(fluxCamera ? 'Caméra active' : 'Caméra inactive')}</span>
      </header>

      {message && (
        <Notification
          key={`${message.type}-${message.texte}`}
          type={message.type}
          message={t(message.texte)}
          onClose={() => setMessage(null)}
        />
      )}

      <section className="vd-section">
        <div className="vd-section-entete">
          <div>
            <h4>{t('Examens du jour')}</h4>
            <span>{examensAffiches.length} {t('examen(s) planifié(s)')}</span>
          </div>
          <div className="vd-section-entete-outils">
            <div className="pr-outils-tableau" ref={filtresRef}>
              <div className="pr-menu-ancre">
                <button
                  type="button"
                  className={`pr-outil ${filtresOuverts ? 'actif' : ''}`}
                  aria-haspopup="dialog"
                  aria-expanded={filtresOuverts}
                  onClick={() => setFiltresOuverts((ouvert) => !ouvert)}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 7h16M7 12h10m-7 5h4" />
                  </svg>
                  {t('Filtres')}
                  {nombreFiltresActifs > 0 && <span className="pr-compte-filtre">{nombreFiltresActifs}</span>}
                </button>
                {filtresOuverts && (
                  <div className="pr-menu-tableau pr-menu-filtres" role="dialog" aria-label={t('Filtres des examens')}>
                    <b>{t('Filtrer les examens')}</b>
                    <div className="pr-filtres">
                      <label className="pr-filtre">
                        <span>{t('Salle')}</span>
                        <select value={filtres.salle} onChange={(event) => setFiltres((actuels) => ({ ...actuels, salle: event.target.value }))}>
                          <option value="">{t('Toutes les salles')}</option>
                          {sallesDisponibles.map((salle) => <option key={salle} value={salle}>{salle}</option>)}
                        </select>
                      </label>
                      <label className="pr-filtre">
                        <span>{t('Matière')}</span>
                        <select value={filtres.matiere} onChange={(event) => setFiltres((actuels) => ({ ...actuels, matiere: event.target.value }))}>
                          <option value="">{t('Toutes les matières')}</option>
                          {matieresDisponibles.map((matiere) => <option key={matiere} value={matiere}>{matiere}</option>)}
                        </select>
                      </label>
                      <label className="pr-filtre">
                        <span>{t('Niveau')}</span>
                        <select
                          value={filtres.niveau}
                          onChange={(event) => setFiltres((actuels) => ({ ...actuels, niveau: event.target.value, parcours: '' }))}
                        >
                          <option value="">{t('Tous les niveaux')}</option>
                          {niveauxDisponibles.map((niveau) => <option key={niveau} value={niveau}>{niveau}</option>)}
                        </select>
                      </label>
                      <label className="pr-filtre">
                        <span>{t('Parcours')}</span>
                        <select
                          value={filtres.parcours}
                          onChange={(event) => setFiltres((actuels) => ({ ...actuels, parcours: event.target.value }))}
                          disabled={!parcoursDisponibles.length}
                        >
                          <option value="">{t('Tous les parcours')}</option>
                          {parcoursDisponibles.map((parcours) => (
                            <option key={parcours} value={parcours}>{libelleParcours(parcours)}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="pr-menu-bas">
                      <span>{nombreFiltresActifs ? `${nombreFiltresActifs} filtre(s) actif(s)` : t('Aucun filtre actif')}</span>
                      {nombreFiltresActifs > 0 && (
                        <button type="button" onClick={() => setFiltres({ salle: '', matiere: '', niveau: '', parcours: '' })}>
                          {t('Tout effacer')}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
            <span className="vd-date">{examensAffiches[0] ? dateLocale(examensAffiches[0].examen.date_examen, locale) : t('Aujourd’hui')}</span>
          </div>
        </div>

        {chargement ? (
          <div className="vd-vide">{t('Chargement des examens…')}</div>
        ) : examensAffiches.length ? (
          examensFiltres.length ? (
            <div className="vd-cartes-examens">
            {examensFiltres.map((carte) => {
              const examen = carte.examen;
              const phaseCarte = phaseExamen(examen, instantCourant);
              const selectionne = examen.id === examenId;
              return (
                <button
                  type="button"
                  key={examen.id}
                  className={`vd-carte-examen ${selectionne ? 'selectionne' : ''}`}
                  disabled={chargementCamera}
                  onClick={() => selectionnerExamen(examen.id)}
                  aria-pressed={selectionne}
                >
                  <span className={`vd-phase ${phaseCarte}`}>{t(phaseTexte[phaseCarte] || phaseCarte)}</span>
                  <span className={`vd-session-type ${examen.type_session === 'rattrapage' ? 'rattrapage' : 'normale'}`}>
                    {t(examen.type_session === 'rattrapage' ? 'Rattrapage' : 'Normale')}
                  </span>
                  <strong>{examen.matiere}</strong>
                  <span>{libelleClasse(examen)}</span>
                  <small className="vd-carte-date">{dateLocale(examen.date_examen, locale)}</small>
                  <span className="vd-carte-bas">
                    <span>{examen.salle}</span>
                    <span>{examen.heure_debut}–{examen.heure_fin}</span>
                  </span>
                  <span className="vd-mini-progression">
                    <span style={{ width: `${carte.pourcentage}%` }} />
                  </span>
                  <small>{carte.presents} / {carte.effectif} {t('présents')}</small>
                </button>
              );
            })}
            </div>
          ) : (
            <div className="vd-vide">{t('Aucun examen ne correspond à ces filtres.')}</div>
          )
        ) : (
          <div className="vd-vide">
            <span className="vd-vide-icone" aria-hidden="true">—</span>
            {t(examens.length
              ? 'Aucun examen en cours ou à venir aujourd’hui.'
              : 'Aucun examen n’est planifié aujourd’hui pour cette année.')}
          </div>
        )}
      </section>

      {carteActive && (
        <section className="vd-section vd-presences">
          <div className="vd-section-entete">
            <div>
              <h4>{carteActive.examen.matiere} · {libelleClasse(carteActive.examen)}</h4>
              <span>
                {t(carteActive.examen.type_session === 'rattrapage' ? 'Rattrapage' : 'Normale')}
                {' · '}{carteActive.examen.salle} · {detailActif?.liste.length || carteActive.effectif} {t('étudiant(s)')}
              </span>
            </div>
            <div className="vd-section-actions">
              {fluxCamera ? (
                <button type="button" className="vd-camera-action arreter" onClick={arreterCamera}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M9 9h6v6H9z" />
                  </svg>
                  {t('Arrêter la caméra')}
                </button>
              ) : (
                <button
                  type="button"
                  className="vd-camera-action activer"
                  onClick={demarrerCamera}
                  disabled={chargementCamera || !['en_cours', 'cloture'].includes(phaseActive)}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="6" width="13" height="12" rx="2" />
                    <path d="m16 10-5-3v10l5-3" />
                    <circle cx="9.5" cy="12" r="2" />
                  </svg>
                  {chargementCamera
                    ? t('Préparation…')
                    : phaseActive === 'a_venir'
                      ? t('Examen à venir')
                      : phaseActive === 'cloture'
                        ? t('Pointage ouvert jusqu’à 20 min après la fin')
                        : phaseActive === 'terminee'
                          ? t('Examen terminé')
                          : t('Activer la caméra')}
                </button>
              )}
              <div className="vd-compteur">
                <b>{presents}</b> / {detailActif?.liste.length || carteActive.effectif} {t('présents')}
              </div>
            </div>
          </div>

          <div className="vd-camera-panel">
            <div className="vd-camera-titre">
              <div>
                <strong>{t('Contrôle de présence par caméra')}</strong>
                <span>
                  {t('La caméra démarre à l’heure prévue et reste active pendant l’examen et les 20 minutes suivant sa fin. Le navigateur peut demander l’autorisation d’accès. Seuls les visages enrôlés sont reconnus.')}
                </span>
              </div>
            </div>
            <div className={`vd-camera-horaire ${phaseActive || ''}`} aria-live="polite">
              <span className="vd-camera-horaire-point" />
              <div>
                <strong>{t(phaseTexte[phaseActive] || 'Caméra inactive')}</strong>
                <small>
                  {phaseActive === 'a_venir'
                    ? `${t('Démarrage automatique dans')} ${dureeRestante(debutActif - instantCourant)}`
                    : phaseActive === 'en_cours'
                      ? `${t('Arrêt automatique à')} ${heureArretCamera(carteActive.examen, locale)}`
                      : phaseActive === 'cloture'
                        ? `${t('Arrêt automatique dans')} ${dureeRestante(finPresenceActive - instantCourant)}`
                        : t('La période de présence est terminée.')}
                </small>
              </div>
            </div>
            <div className={`vd-camera-zone ${fluxCamera ? 'active' : ''}`}>
              {fluxCamera ? (
                <>
                  <video ref={videoRef} className="vd-video" autoPlay muted playsInline />
                  <span className="vd-cadre-cible" aria-hidden="true" />
                  <span className="vd-scan-line" aria-hidden="true" />
                  <div className="vd-visages-detectes" aria-hidden="true">
                    <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                      {visagesDetectes.map((visage, index) => (
                        <path
                          key={index}
                          className={`vd-contour-visage ${visagesDetectes.length > 1 ? 'multiple' : ''}`}
                          d={visage.contour}
                        />
                      ))}
                    </svg>
                    {visagesDetectes.map((visage, index) => (
                      <span
                        key={index}
                        className={`vd-cadre-visage ${visagesDetectes.length > 1 ? 'multiple' : ''}`}
                        style={visage}
                      />
                    ))}
                  </div>
                  <span className={`vd-etat-scan ${etatReconnaissance === 'Aucun visage détecté.' ? 'sans-visage' : ''}`}><i />{t(etatReconnaissance)}</span>
                </>
              ) : (
                <div className="vd-camera-attente">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="6" width="13" height="12" rx="2" />
                    <path d="m16 10 5-3v10l-5-3" />
                    <circle cx="9.5" cy="12" r="2" />
                  </svg>
                  <span>{t(etatReconnaissance)}</span>
                  {phaseActive === 'a_venir' && <small>{t('La caméra sera disponible au début de l’examen.')}</small>}
                </div>
              )}
            </div>
          </div>

          <label className="vd-recherche">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="search"
              value={recherche}
              onChange={(event) => setRecherche(event.target.value)}
              placeholder={t('Rechercher par nom ou matricule…')}
              aria-label={t('Rechercher un étudiant par nom ou matricule')}
            />
          </label>

          {!detailActif ? (
            <div className="vd-vide">{t('Chargement de la liste…')}</div>
          ) : etudiantsFiltres.length ? (
            <div className="vd-table-conteneur">
              <table className="vd-table">
                <thead>
                  <tr>
                    <th>{t('Étudiant')}</th>
                    <th>{t('Matricule')}</th>
                    <th>{t('Présence')}</th>
                  </tr>
                </thead>
                <tbody>
                  {etudiantsFiltres.map((etudiant) => (
                    <tr key={etudiant.etudiant_id}>
                      <td>
                        <strong>{etudiant.nom}</strong>
                        {Number(etudiant.classe_id) !== Number(detailActif.examen.classe_id) && (
                          <small className="vd-classe-externe">
                            {[etudiant.niveau, libelleParcours(etudiant.parcours), etudiant.groupe && `G${etudiant.groupe}`]
                              .filter(Boolean)
                              .join(' · ')}
                          </small>
                        )}
                      </td>
                      <td><span className="vd-matricule">{formaterMatricule(etudiant.matricule, etudiant.parcours)}</span></td>
                      <td>
                        {etudiant.present ? (
                          <span className="vd-badge-present">
                            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="m4 10 4 4 8-8" />
                            </svg>
                            {t('Présent')}{etudiant.heure_arrivee ? ` · ${String(etudiant.heure_arrivee).slice(11, 16)}` : ''}
                          </span>
                        ) : (
                          <span className="vd-badge-attente">{t('En attente')}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="vd-vide">{t('Aucun étudiant ne correspond à cette recherche.')}</div>
          )}
        </section>
      )}
    </div>
  );
}
