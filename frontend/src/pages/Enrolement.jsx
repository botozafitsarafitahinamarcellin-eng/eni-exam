import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from '../services/api';
import { useAnnee } from '../context/AnneeContext';
import { useLanguage } from '../context/LanguageContext';
import Notification from '../components/Notification';
import { formaterMatricule, libelleParcours, NIVEAUX } from '../constantes';
import usePersistedState from '../usePersistedState';
import usePageSearch from '../usePageSearch';
import './Enrolement.css';

const NOMBRE_CAPTURES = 3;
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
      .catch((e) => {
        faceApiPromise = null;
        throw e;
      });
  }
  return faceApiPromise;
}

export default function Enrolement() {
  const { annee } = useAnnee();
  return <FormulaireEnrolement key={annee?.id ?? 'sans-annee'} annee={annee} />;
}

function FormulaireEnrolement({ annee }) {
  const { t } = useLanguage();
  const anneeId = annee?.id;
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const faceApiRef = useRef(null);
  const filtreRef = useRef(null);
  const choixEtudiantRef = useRef(null);
  const choixEtudiantBoutonRef = useRef(null);
  const choixEtudiantMenuRef = useRef(null);
  const [etudiants, setEtudiants] = useState([]);
  const [etudiantId, setEtudiantId] = useState('');
  const [recherche, setRecherche] = usePersistedState('filtres:enrolement:recherche', '');
  usePageSearch(setRecherche);
  const [niveauFiltre, setNiveauFiltre] = usePersistedState('filtres:enrolement:niveau', '');
  const [parcoursFiltre, setParcoursFiltre] = usePersistedState('filtres:enrolement:parcours', '');
  const [groupeFiltre, setGroupeFiltre] = usePersistedState('filtres:enrolement:groupe', '');
  const [filtresOuverts, setFiltresOuverts] = useState(false);
  const [choixEtudiantOuvert, setChoixEtudiantOuvert] = useState(false);
  const [flux, setFlux] = useState(null);
  const [modelesPrets, setModelesPrets] = useState(false);
  const [detectionVisages, setDetectionVisages] = useState([]);
  const [etatDetection, setEtatDetection] = useState('attente');
  const [chargement, setChargement] = useState(Boolean(anneeId));
  const [cameraEnCours, setCameraEnCours] = useState(false);
  const [captureEnCours, setCaptureEnCours] = useState(false);
  const [enregistrement, setEnregistrement] = useState(false);
  const [descripteurs, setDescripteurs] = useState([]);
  const [photoFaciale, setPhotoFaciale] = useState('');
  const [consentement, setConsentement] = useState(false);
  const [erreur, setErreur] = useState('');
  const [message, setMessage] = useState('');

  const niveaux = NIVEAUX;
  const parcoursDisponibles = useMemo(
    () => [...new Set([...etudiants
      .filter((e) => !niveauFiltre || String(e.niveau) === niveauFiltre)
      .map((e) => libelleParcours(e.parcours))
      .filter(Boolean), 'ISII', 'ISRI'])]
      .sort((a, b) => String(a).localeCompare(String(b), 'fr', { numeric: true, sensitivity: 'base' })),
    [etudiants, niveauFiltre]
  );
  const groupesDisponibles = useMemo(
    () => [...new Set(etudiants
      .filter((e) => (!niveauFiltre || String(e.niveau) === niveauFiltre)
        && (!parcoursFiltre || libelleParcours(e.parcours) === libelleParcours(parcoursFiltre)))
      .map((e) => e.groupe)
      .filter(Boolean))]
      .sort((a, b) => String(a).localeCompare(String(b), 'fr', { numeric: true, sensitivity: 'base' })),
    [etudiants, niveauFiltre, parcoursFiltre]
  );
  const etudiantsFiltres = useMemo(() => {
    const terme = recherche.trim().toLocaleLowerCase('fr');
    return etudiants.filter((e) => (!niveauFiltre || String(e.niveau) === niveauFiltre)
      && (!parcoursFiltre || libelleParcours(e.parcours) === libelleParcours(parcoursFiltre))
      && (!groupeFiltre || String(e.groupe) === groupeFiltre)
      && (!terme || `${e.nom} ${e.matricule} ${e.niveau} ${e.parcours} ${e.groupe}`
        .toLocaleLowerCase('fr')
        .includes(terme)));
  }, [etudiants, groupeFiltre, niveauFiltre, parcoursFiltre, recherche]);
  const etudiant = etudiants.find((e) => String(e.id) === etudiantId);
  const nombreEnroles = etudiants.filter((e) => e.enrole).length;
  const progression = etudiants.length ? Math.round((nombreEnroles / etudiants.length) * 100) : 0;
  const nombreFiltresActifs = [niveauFiltre, parcoursFiltre, groupeFiltre].filter(Boolean).length;

  useEffect(() => {
    if (!filtresOuverts) return undefined;
    const fermerExterieur = (event) => {
      if (!filtreRef.current?.contains(event.target)) setFiltresOuverts(false);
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
    if (!choixEtudiantOuvert) return undefined;
    const fermerExterieur = (event) => {
      if (!choixEtudiantRef.current?.contains(event.target)) setChoixEtudiantOuvert(false);
    };
    const fermerEchap = (event) => {
      if (event.key === 'Escape') {
        setChoixEtudiantOuvert(false);
        choixEtudiantBoutonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', fermerExterieur);
    window.addEventListener('keydown', fermerEchap);
    return () => {
      document.removeEventListener('pointerdown', fermerExterieur);
      window.removeEventListener('keydown', fermerEchap);
    };
  }, [choixEtudiantOuvert]);

  useEffect(() => {
    let actif = true;
    if (!anneeId) return () => { actif = false; };
    api.get('/etudiants', { params: { annee_id: anneeId } })
      .then(({ data }) => {
        if (actif) setEtudiants(data);
      })
      .catch((e) => {
        if (actif) setErreur(e.response?.data?.erreur || 'Impossible de charger les étudiants.');
      })
      .finally(() => {
        if (actif) setChargement(false);
      });
    return () => { actif = false; };
  }, [anneeId]);

  useEffect(() => {
    let actif = true;
    chargerFaceApi()
      .then((faceapi) => {
        if (actif) {
          faceApiRef.current = faceapi;
          setModelesPrets(true);
        }
      })
      .catch((e) => {
        console.error('Échec du chargement des modèles de reconnaissance faciale.', e);
        if (actif) setErreur('Les modèles de reconnaissance faciale sont introuvables.');
      });
    return () => { actif = false; };
  }, []);

  const arreterCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setFlux(null);
    setDetectionVisages([]);
    setEtatDetection('attente');
  }, []);

  function reinitialiserSelectionEtudiant() {
    arreterCamera();
    setEtudiantId('');
    setConsentement(false);
    annulerCaptures();
  }

  useEffect(() => {
    if (videoRef.current && flux) videoRef.current.srcObject = flux;
  }, [flux]);

  useEffect(() => {
    if (!flux || !modelesPrets) return undefined;
    let actif = true;
    let minuterie;
    const analyser = async () => {
      const video = videoRef.current;
      if (!actif) return;
      if (!video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth) {
        minuterie = window.setTimeout(analyser, 350);
        return;
      }
      try {
        const detections = await faceApiRef.current.detectAllFaces(
          video,
          new faceApiRef.current.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.45 })
        ).withFaceLandmarks();
        if (!actif) return;
        setDetectionVisages(detections.map(({ detection, landmarks }) => {
          const { x, y, width, height } = detection.box;
          const machoire = landmarks.getJawOutline();
          const centre = x + width / 2;
          const px = (valeur) => (valeur / video.videoWidth) * 100;
          const py = (valeur) => (valeur / video.videoHeight) * 100;
          const contour = [
            `M ${px(machoire[0].x)} ${py(machoire[0].y)}`,
            `C ${px(x + width * 0.08)} ${py(y + height * 0.16)}, ${px(x + width * 0.2)} ${py(y)}, ${px(centre)} ${py(y)}`,
            `C ${px(x + width * 0.8)} ${py(y)}, ${px(x + width * 0.92)} ${py(y + height * 0.16)}, ${px(machoire[machoire.length - 1].x)} ${py(machoire[machoire.length - 1].y)}`,
            ...machoire.slice(0, -1).reverse().map((point) => `L ${px(point.x)} ${py(point.y)}`),
            'Z',
          ].join(' ');
          return {
            left: `${(x / video.videoWidth) * 100}%`,
            top: `${(y / video.videoHeight) * 100}%`,
            width: `${(width / video.videoWidth) * 100}%`,
            height: `${(height / video.videoHeight) * 100}%`,
            contour,
          };
        }));
        setEtatDetection(detections.length === 1 ? 'visage' : detections.length > 1 ? 'plusieurs' : 'aucun');
      } catch (e) {
        console.error('Échec de l’analyse du flux vidéo.', e);
        if (actif) setEtatDetection('erreur');
      }
      if (actif) minuterie = window.setTimeout(analyser, 350);
    };
    analyser();
    return () => {
      actif = false;
      window.clearTimeout(minuterie);
    };
  }, [flux, modelesPrets]);

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  async function demarrerCamera() {
    setErreur('');
    setMessage('');
    setCameraEnCours(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Caméra indisponible dans ce contexte.');
      }
      const nouveauFlux = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      arreterCamera();
      streamRef.current = nouveauFlux;
      setFlux(nouveauFlux);
      setDescripteurs([]);
      setPhotoFaciale('');
    } catch (e) {
      const detail = e.name === 'NotAllowedError'
        ? 'Accès à la caméra impossible.'
        : e.name === 'NotFoundError'
          ? 'Aucune caméra n’a été détectée sur cet appareil.'
          : e.message || 'Impossible de démarrer la caméra.';
      setErreur(detail);
    } finally {
      setCameraEnCours(false);
    }
  }

  async function capturer() {
    const video = videoRef.current;
    if (!video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      setErreur('Attends que le flux vidéo soit prêt avant de capturer.');
      return;
    }
    setErreur('');
    setCaptureEnCours(true);
    try {
      const faceapi = faceApiRef.current;
      if (!faceapi) throw new Error('Le modèle de détection du visage n’est pas prêt.');
      const detections = await faceapi
        .detectAllFaces(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 }))
        .withFaceLandmarks()
        .withFaceDescriptors();
      if (detections.length !== 1) {
        setErreur(detections.length === 0
          ? 'Aucun visage détecté. Place ton visage au centre, dans un endroit bien éclairé.'
          : 'Plusieurs visages détectés. Assure-toi qu’une seule personne est devant la caméra.');
        return;
      }
      if (descripteurs.length === 0) {
        const { x, y, width, height } = detections[0].detection.box;
        const marge = Math.max(width, height) * 0.2;
        const gauche = Math.max(0, x - marge);
        const haut = Math.max(0, y - marge);
        const taille = Math.min(
          Math.max(width, height) + marge * 2,
          video.videoWidth - gauche,
          video.videoHeight - haut
        );
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = 320;
        const contexte = canvas.getContext('2d');
        if (!contexte) throw new Error('Impossible de préparer la photo du visage.');
        contexte.drawImage(video, gauche, haut, taille, taille, 0, 0, 320, 320);
        setPhotoFaciale(canvas.toDataURL('image/jpeg', 0.78));
      }
      setDescripteurs((actuels) => [...actuels, Array.from(detections[0].descriptor)]);
      setMessage('');
    } catch (e) {
      console.error('Échec de la détection du visage.', e);
      setErreur('La détection du visage a échoué. Réessaie avec le visage bien éclairé et face à la caméra.');
    } finally {
      setCaptureEnCours(false);
    }
  }

  function annulerCaptures() {
    setDescripteurs([]);
    setPhotoFaciale('');
    setErreur('');
    setMessage('');
  }

  async function enregistrer() {
    if (!etudiant || descripteurs.length < NOMBRE_CAPTURES || !photoFaciale || !consentement) return;
    if (etudiant.enrole && !window.confirm(`${t('L’étudiant')} ${etudiant.nom} ${t('est déjà enrôlé. Remplacer ses empreintes faciales ?')}`)) return;
    setEnregistrement(true);
    setErreur('');
    setMessage('');
    try {
      const { data } = await api.post(`/etudiants/${etudiant.id}/enrolement`, {
        descripteurs,
        consentement: true,
        photo_faciale: photoFaciale,
      });
      setEtudiants((actuels) => actuels.map((e) => (
        e.id === etudiant.id ? { ...e, enrole: true, photo_faciale: photoFaciale } : e
      )));
      setDescripteurs([]);
      setPhotoFaciale('');
      setConsentement(false);
      setMessage(data.message || 'Enrôlement enregistré.');
      arreterCamera();
    } catch (e) {
      setErreur(e.response?.data?.erreur || 'Impossible d’enregistrer l’enrôlement.');
    } finally {
      setEnregistrement(false);
    }
  }

  return (
    <div className="enr">
      <section className="enr-intro">
        <div className="enr-intro-contenu">
          <span className="enr-surtitre">{t('GESTION DES PRÉSENCES')}</span>
          <h3>{t('Enrôlement facial')}</h3>
        </div>
        <aside className="enr-resume">
          <span className="enr-annee">{annee?.libelle || t('Aucune année sélectionnée')}</span>
          <div className="enr-resume-chiffres">
            <strong>{nombreEnroles}<small> / {etudiants.length}</small></strong>
            <span>{t('étudiants enrôlés')}</span>
          </div>
          <div
            className="enr-barre-progression"
            role="progressbar"
            aria-label={t('Progression des enrôlements')}
            aria-valuemin="0"
            aria-valuemax="100"
            aria-valuenow={progression}
          >
            <span style={{ width: `${progression}%` }} />
          </div>
          <small className="enr-pourcentage">{progression}% {t('de la promotion')}</small>
        </aside>
      </section>

      {erreur && <Notification type="err" message={t(erreur)} onClose={() => setErreur('')} />}
      {message && <Notification type="ok" message={t(message)} onClose={() => setMessage('')} />}

      <div className="enr-parcours">
        <section className="enr-carte enr-carte-etudiant">
          <h4>{t('Étudiant')}</h4>
          <div className="enr-choix">
            <div className="enr-outils">
              <svg className="enr-recherche-icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <label className="enr-recherche">
                <input
                  type="search"
                  value={recherche}
                  onChange={(e) => {
                    if (etudiantId) reinitialiserSelectionEtudiant();
                    setRecherche(e.target.value);
                  }}
                  placeholder={t('Nom, numéro ou classe…')}
                  aria-label={t('Rechercher un étudiant par nom, numéro ou classe')}
                  disabled={chargement || !etudiants.length}
                />
              </label>
              <div className="enr-filtre" ref={filtreRef}>
                <button
                  type="button"
                  className={`enr-filtre-bouton ${nombreFiltresActifs ? 'actif' : ''}`}
                  aria-label={t('Filtrer les étudiants')}
                  aria-expanded={filtresOuverts}
                  aria-haspopup="dialog"
                  onClick={() => setFiltresOuverts((ouvert) => !ouvert)}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 6h16M7 12h10m-7 6h4" />
                    <circle cx="8" cy="6" r="1.5" fill="currentColor" stroke="none" />
                    <circle cx="15" cy="12" r="1.5" fill="currentColor" stroke="none" />
                    <circle cx="11" cy="18" r="1.5" fill="currentColor" stroke="none" />
                  </svg>
                  <span>{t('Filtres')}</span>
                  {nombreFiltresActifs > 0 && <span className="enr-filtre-compte">{nombreFiltresActifs}</span>}
                </button>
                {filtresOuverts && (
                  <div className="enr-filtre-menu" role="dialog" aria-label={t('Filtrer les étudiants')}>
                    <b>{t('Filtrer les étudiants')}</b>
                    <div className="enr-filtres">
                      <label className="enr-champ">
                        <span>{t('Niveau')}</span>
                        <select
                          value={niveauFiltre}
                          onChange={(e) => {
                            if (etudiantId) reinitialiserSelectionEtudiant();
                            setNiveauFiltre(e.target.value);
                            setParcoursFiltre('');
                            setGroupeFiltre('');
                          }}
                          disabled={chargement || !niveaux.length}
                        >
                          <option value="">{t('Tous les niveaux')}</option>
                          {niveaux.map((niveau) => <option key={niveau} value={niveau}>{niveau}</option>)}
                        </select>
                      </label>
                      <label className="enr-champ">
                        <span>{t('Parcours')}</span>
                        <select
                          value={libelleParcours(parcoursFiltre)}
                          onChange={(e) => {
                            if (etudiantId) reinitialiserSelectionEtudiant();
                            setParcoursFiltre(e.target.value);
                            setGroupeFiltre('');
                          }}
                          disabled={chargement || !parcoursDisponibles.length}
                        >
                          <option value="">{t('Tous les parcours')}</option>
                          {parcoursDisponibles.map((parcours) => <option key={parcours} value={parcours}>{parcours}</option>)}
                        </select>
                      </label>
                      <label className="enr-champ">
                        <span>{t('Groupe')}</span>
                        <select
                          value={groupeFiltre}
                          onChange={(e) => {
                            if (etudiantId) reinitialiserSelectionEtudiant();
                            setGroupeFiltre(e.target.value);
                          }}
                          disabled={chargement || !groupesDisponibles.length}
                        >
                          <option value="">{t('Tous les groupes')}</option>
                          {groupesDisponibles.map((groupe) => <option key={groupe} value={groupe}>{groupe}</option>)}
                        </select>
                      </label>
                    </div>
                    <div className="enr-menu-bas">
                      <span>{nombreFiltresActifs ? `${nombreFiltresActifs} filtre(s) actif(s)` : t('Aucun filtre actif')}</span>
                      {nombreFiltresActifs > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (etudiantId) reinitialiserSelectionEtudiant();
                            setNiveauFiltre('');
                            setParcoursFiltre('');
                            setGroupeFiltre('');
                          }}
                        >
                          {t('Tout effacer')}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
            <div className="enr-champ enr-champ-etudiant" ref={choixEtudiantRef}>
              <span>{t('Étudiant')} ({etudiantsFiltres.length})</span>
              <button
                type="button"
                className={`enr-choix-etudiant-bouton ${choixEtudiantOuvert ? 'ouvert' : ''}`}
                ref={choixEtudiantBoutonRef}
                aria-haspopup="listbox"
                aria-expanded={choixEtudiantOuvert}
                disabled={chargement || !etudiantsFiltres.length}
                onClick={() => setChoixEtudiantOuvert((ouvert) => !ouvert)}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
                  event.preventDefault();
                  setChoixEtudiantOuvert(true);
                  window.requestAnimationFrame(() => {
                    const options = choixEtudiantMenuRef.current?.querySelectorAll('[role="option"]');
                    options?.[event.key === 'ArrowUp' ? options.length - 1 : 0]?.focus();
                  });
                }}
              >
                {etudiant ? (
                  <>
                    <span className="enr-option-numero">{formaterMatricule(etudiant.matricule, etudiant.parcours)}</span>
                    <span className="enr-option-identite">
                      <strong>{etudiant.nom}</strong>
                      <small>{etudiant.niveau} {libelleParcours(etudiant.parcours)} {etudiant.groupe}</small>
                    </span>
                    <span className={`enr-statut-option ${etudiant.enrole ? 'enrole' : 'a-enroler'}`}>
                      {t(etudiant.enrole ? 'Déjà enrôlé' : 'À enrôler')}
                    </span>
                  </>
                ) : (
                  <span className="enr-choix-etudiant-placeholder">
                    {t(chargement ? 'Chargement…' : 'Choisir un étudiant…')}
                  </span>
                )}
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m7 10 5 5 5-5" />
                </svg>
              </button>
              {choixEtudiantOuvert && (
                <div
                  className="enr-choix-etudiant-menu"
                  ref={choixEtudiantMenuRef}
                  role="listbox"
                  aria-label={t('Choisir un étudiant…')}
                  onKeyDown={(event) => {
                    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
                    event.preventDefault();
                    const options = [...(choixEtudiantMenuRef.current?.querySelectorAll('[role="option"]') || [])];
                    const index = options.indexOf(document.activeElement);
                    const nextIndex = event.key === 'Home'
                      ? 0
                      : event.key === 'End'
                        ? options.length - 1
                        : (index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
                    options[nextIndex]?.focus();
                  }}
                >
                  {etudiantsFiltres.map((e) => (
                    <button
                      type="button"
                      role="option"
                      aria-selected={String(e.id) === etudiantId}
                      className={`enr-option-etudiant ${String(e.id) === etudiantId ? 'selectionne' : ''}`}
                      key={e.id}
                      onClick={() => {
                        arreterCamera();
                        setEtudiantId(String(e.id));
                        setConsentement(false);
                        annulerCaptures();
                        setChoixEtudiantOuvert(false);
                      }}
                    >
                      <span className="enr-option-numero">{formaterMatricule(e.matricule, e.parcours)}</span>
                      <span className="enr-option-identite">
                        <strong>{e.nom}</strong>
                        <small>{e.niveau} {libelleParcours(e.parcours)} {e.groupe}</small>
                      </span>
                      <span className={`enr-statut-option ${e.enrole ? 'enrole' : 'a-enroler'}`}>
                        {t(e.enrole ? 'Déjà enrôlé' : 'À enrôler')}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          {anneeId && !chargement && !etudiants.length && !erreur && (
            <p className="enr-aide">{t('Aucun étudiant dans cette année universitaire.')}</p>
          )}
          {!!etudiants.length && !etudiantsFiltres.length && (
            <p className="enr-aide">{t('Aucun étudiant ne correspond à cette recherche.')}</p>
          )}
          {etudiant && (
            <div className="enr-etudiant-selectionne">
              <span className="enr-avatar-etudiant" aria-hidden="true">{etudiant.nom.trim().charAt(0).toLocaleUpperCase('fr')}</span>
              <div>
                <strong>{etudiant.nom}</strong>
                <small>{formaterMatricule(etudiant.matricule, etudiant.parcours)} · {etudiant.niveau} {libelleParcours(etudiant.parcours)} {etudiant.groupe}</small>
              </div>
              <span className={`enr-etat-etudiant ${etudiant.enrole ? 'deja-enrole' : ''}`}>
                {t(etudiant.enrole ? 'Déjà enrôlé' : 'À enrôler')}
              </span>
            </div>
          )}
        </section>

        <section className="enr-carte enr-carte-consentement">
          <h4>{t('Consentement')}</h4>
          <p className="enr-aide enr-consentement-texte">
            {t('Les images de la caméra sont analysées sur cet appareil ; seules les empreintes faciales numériques sont envoyées au serveur. Elles sont utilisées pour la reconnaissance des présences.')}
          </p>
          <label className="enr-case">
            <input
              type="checkbox"
              checked={consentement}
              onChange={(e) => {
                setConsentement(e.target.checked);
                if (!e.target.checked) {
                  arreterCamera();
                  annulerCaptures();
                }
              }}
              disabled={!etudiant}
            />
            <span>{t('Je confirme avoir recueilli le consentement de l’étudiant pour cet enrôlement facial.')}</span>
          </label>
        </section>

        <section className="enr-carte enr-carte-capture">
          <div className="enr-titre-carte">
            <div>
              <h4>{t('Capture faciale')}</h4>
            </div>
            <span className={`enr-etat ${modelesPrets ? 'pret' : ''}`}>
              {t(modelesPrets ? 'Détection prête' : 'Chargement de la détection…')}
            </span>
          </div>
          <div className="enr-camera">
            {flux ? (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  onLoadedMetadata={(e) => e.currentTarget.play().catch((err) => {
                    console.error('Impossible de lire le flux caméra.', err);
                    setErreur('Impossible de lire le flux vidéo de la caméra.');
                  })}
                />
                <div className="enr-visages" aria-hidden="true">
                  <span className="enr-cadre-cible" />
                  <span className="enr-scan-line" />
                  <svg
                    className="enr-contours-visages"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                  >
                    {detectionVisages.map((visage, index) => (
                      <path
                        key={index}
                        className={`enr-visage-contour ${detectionVisages.length > 1 ? 'multiple' : ''}`}
                        d={visage.contour}
                      />
                    ))}
                  </svg>
                  {detectionVisages.map((visage, index) => (
                    <span
                      key={index}
                      className={`enr-visage-cadre ${detectionVisages.length > 1 ? 'multiple' : ''}`}
                      style={visage}
                    />
                  ))}
                </div>
                <span className={`enr-etat-detection ${etatDetection}`} aria-live="polite">
                  {t(!modelesPrets
                    ? 'Préparation de l’analyse du visage…'
                    : etatDetection === 'visage'
                      ? 'Visage détecté'
                      : etatDetection === 'plusieurs'
                        ? 'Plusieurs visages détectés'
                        : etatDetection === 'aucun'
                          ? 'Aucun visage détecté'
                          : etatDetection === 'erreur'
                            ? 'Analyse momentanément indisponible'
                            : 'Analyse en cours…')}
                </span>
              </>
            ) : (
              <div className="enr-camera-vide">
                <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                  <rect x="5" y="11" width="28" height="26" rx="4" />
                  <path d="m33 19 10-6v22l-10-6" />
                  <circle cx="19" cy="24" r="6" />
                </svg>
              </div>
            )}
          </div>
          <div className="enr-actions">
            {!flux ? (
              <button type="button" className="enr-bouton principal" onClick={demarrerCamera} disabled={!etudiant || !consentement || cameraEnCours}>
                {t(cameraEnCours ? 'Démarrage…' : 'Activer la caméra')}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="enr-bouton principal"
                  onClick={capturer}
                  disabled={!consentement || !modelesPrets || captureEnCours || descripteurs.length >= NOMBRE_CAPTURES}
                >
                  {captureEnCours ? t('Analyse du visage…') : `${t('Capturer')} (${descripteurs.length}/${NOMBRE_CAPTURES})`}
                </button>
                <button type="button" className="enr-bouton" onClick={arreterCamera}>
                  {t('Arrêter la caméra')}
                </button>
                {descripteurs.length > 0 && (
                  <button type="button" className="enr-bouton discret" onClick={annulerCaptures}>
                    {t('Recommencer')}
                  </button>
                )}
              </>
            )}
          </div>
          <div className="enr-pastilles" aria-live="polite">
            {Array.from({ length: NOMBRE_CAPTURES }, (_, i) => (
              <span key={i} className={i < descripteurs.length ? 'prise' : ''}>
                {i < descripteurs.length ? '✓' : i + 1} {t('Capture')} {i + 1}
              </span>
            ))}
          </div>
          {photoFaciale && (
            <div className="enr-apercu-photo">
              <img src={photoFaciale} alt={`${t('Aperçu du visage de')} ${etudiant?.nom || t('l’étudiant')}`} />
            </div>
          )}
          <button
            type="button"
            className="enr-bouton principal"
            onClick={enregistrer}
            disabled={!etudiant || descripteurs.length < NOMBRE_CAPTURES || !photoFaciale || !consentement || enregistrement}
          >
            {t(enregistrement ? 'Enregistrement…' : 'Enregistrer l’enrôlement')}
          </button>
        </section>
      </div>
    </div>
  );
}
